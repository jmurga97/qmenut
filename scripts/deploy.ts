// Orquestador de deploy, único camino a Cloudflare (sin Workers Builds ni CI):
// git → preflight → codegen → lint → type check → unit tests → build (apps cambiadas, 1x) → E2E → migraciones D1 → deploy.
//
//   bun run deploy --development
//   bun run deploy --production [--allow-data-loss] [--auto-rollback] [--skip-e2e] [--all] [--plan]
//
// Solo despliega las apps cuyo código cambió desde el último deploy correcto de ese entorno
// (tag local deployed/<entorno>). Sin tag, o con --all, despliega todo. --plan solo muestra qué desplegaría.
//
// El flag de entorno es obligatorio (no hay default). El primer paso que falla detiene todo.
// Production sale solo de main limpio e igual a origin/main, y corre la E2E completa;
// development corre solo las historias @critical.
// En production las migraciones se auto-confirman: escribir --production ya es la confirmación
// que el wrapper de migraciones exige.

import { join, relative, resolve } from "node:path";

import { $ } from "bun";

type Environment = "development" | "production";

interface EnvironmentConfig {
  apiBaseUrl: string;
  devFixedOtp: string;
  // Turnstile widget for the landing sign-up (public site key; the secret lives in the API Worker).
  turnstileSiteKey: string;
}

const ENVIRONMENT_CONFIGS: Record<Environment, EnvironmentConfig> = {
  development: {
    apiBaseUrl: "https://api.dev.qmenut.app",
    devFixedOtp: "000000",
    turnstileSiteKey: "1x00000000000000000000AA",
  },
  production: {
    apiBaseUrl: "https://api.qmenut.app",
    devFixedOtp: "",
    // Site key of the qmenut.app Turnstile widget (public); the secret is the API's TURNSTILE_SECRET_KEY.
    turnstileSiteKey: "0x4AAAAAAF7JFM7N4u3p7XwL",
  },
};

const KNOWN_FLAGS = new Set([
  "--development",
  "--production",
  "--allow-data-loss",
  "--auto-rollback",
  "--skip-e2e",
  "--all",
  "--plan",
]);
const MIGRATION_FLAGS = new Set(["--allow-data-loss", "--auto-rollback"]);

const rootDirectory = resolve(import.meta.dir, "..");
const opsDirectory = resolve(rootDirectory, "../qmenut-ops");

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function parseArguments(arguments_: string[]): {
  deployAll: boolean;
  environment: Environment;
  migrationFlags: string[];
  planOnly: boolean;
  skipE2e: boolean;
} {
  const unknown = arguments_.filter((argument) => !KNOWN_FLAGS.has(argument));
  if (unknown.length > 0) fail(`Argumentos desconocidos: ${unknown.join(", ")}`);

  const selected = arguments_.filter((argument) => argument === "--development" || argument === "--production");
  if (selected.length !== 1) {
    fail(
      "Usage: bun run deploy --development | --production [--allow-data-loss] [--auto-rollback] [--skip-e2e] [--all] [--plan]",
    );
  }

  return {
    deployAll: arguments_.includes("--all"),
    environment: selected[0] === "--development" ? "development" : "production",
    migrationFlags: arguments_.filter((argument) => MIGRATION_FLAGS.has(argument)),
    planOnly: arguments_.includes("--plan"),
    skipE2e: arguments_.includes("--skip-e2e"),
  };
}

async function run(command: string[], cwd: string, extraEnvironment: Record<string, string> = {}): Promise<void> {
  const child = Bun.spawn(command, {
    cwd,
    env: { ...process.env, ...extraEnvironment },
    stderr: "inherit",
    stdout: "inherit",
  });
  const exitCode = await child.exited;
  if (exitCode !== 0) {
    const directory = relative(rootDirectory, cwd) || ".";
    throw new Error(`exit ${exitCode}: ${command.join(" ")} (cwd: ${directory})`);
  }
}

async function step(title: string, action: () => Promise<void>): Promise<void> {
  console.log(`\n▶ ${title}`);
  await action();
}

const { deployAll, environment, migrationFlags, planOnly, skipE2e } = parseArguments(process.argv.slice(2));
const config = ENVIRONMENT_CONFIGS[environment];
const appDirectory = (name: string) => join(rootDirectory, "apps", name);

const APPS = ["api", "web", "admin", "lab", "referrals", "landing"];
const DEPLOYED_TAG = `deployed/${environment}`;
// Never part of a Worker bundle. Any other root file (bun.lock, tsconfig, this script…) redeploys everything.
const NO_DEPLOY_PATH =
  /^(docs|e2e|\.githooks|\.claude|\.agents|\.interface-design)\/|\.md$|^\.oxlintrc\.jsonc$|^prettier\.config\.js$|^\.\w+ignore$|^skills-lock\.json$/;

async function dependentApps(packageName: string): Promise<string[]> {
  const dependents: string[] = [];
  for (const app of APPS) {
    const manifest = (await Bun.file(join(appDirectory(app), "package.json")).json()) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    if (`@qmenut/${packageName}` in { ...manifest.dependencies, ...manifest.devDependencies }) dependents.push(app);
  }
  return dependents;
}

// Apps whose bundle can differ from the last successful deploy of this environment. Errs towards deploying.
async function appsToDeploy(): Promise<Set<string>> {
  const hasTag = (await $`git rev-parse --verify --quiet ${DEPLOYED_TAG}`.nothrow().quiet()).exitCode === 0;
  if (deployAll || !hasTag) return new Set(APPS);

  // Committed and uncommitted changes since the tag, plus new untracked files.
  const changed = [
    ...(await $`git diff --name-only ${DEPLOYED_TAG}`.text()).split("\n"),
    ...(await $`git ls-files --others --exclude-standard`.text()).split("\n"),
  ].filter((path) => path && !NO_DEPLOY_PATH.test(path));

  const apps = new Set<string>();
  for (const path of changed) {
    const [top, name = ""] = path.split("/");
    if (top === "apps" && APPS.includes(name)) apps.add(name);
    else if (top === "packages") for (const app of await dependentApps(name)) apps.add(app);
    else return new Set(APPS);
  }
  return apps;
}

// The tag message records which branch is live, so `--plan` can show it: development can run any branch.
async function describeDeployed(): Promise<string> {
  const format = "%(contents:subject) · %(*objectname:short) · %(taggerdate:relative)";
  return (await $`git tag -l --format=${format} ${DEPLOYED_TAG}`.text()).trim() || "desconocido (sin tag)";
}

// Lo desplegado en producción tiene que ser exactamente un commit publicado de main.
async function assertProductionGitState(): Promise<void> {
  if ((await $`git status --porcelain`.text()).trim()) {
    throw new Error("Hay cambios sin commitear: commitea antes de desplegar a producción");
  }
  const branch = (await $`git branch --show-current`.text()).trim();
  if (branch !== "main") throw new Error(`Producción se despliega desde main (estás en ${branch || "HEAD suelto"})`);
  await $`git fetch origin main --quiet`;
  const [head, remote] = await Promise.all([$`git rev-parse HEAD`.text(), $`git rev-parse origin/main`.text()]);
  if (head !== remote) throw new Error("main no coincide con origin/main: haz push o pull antes de desplegar");
}

try {
  const branch = (await $`git branch --show-current`.text()).trim() || "HEAD suelto";
  console.log(`\n· Ahora en ${environment}: ${await describeDeployed()}`);
  console.log(`· Vas a desplegar: ${branch}`);

  const apps = await appsToDeploy();
  if (environment === "development") apps.delete("landing");
  if (apps.size === 0) {
    console.log(`\n✓ Nada que desplegar: sin cambios de código desde ${DEPLOYED_TAG}`);
    process.exit(0);
  }
  console.log(`\n▶ Apps a desplegar (${environment}): ${[...apps].join(", ")}`);
  if (environment === "development" && branch !== "develop") {
    const migrations = (await $`git diff --name-only develop...HEAD -- apps/api/migrations`.nothrow().text()).trim();
    if (migrations) {
      console.log("⚠ Este branch trae migraciones: quedan aplicadas en la D1 de development aunque no lo mergees.");
    }
  }
  if (planOnly) process.exit(0);

  if (environment === "production") await step("Git state", assertProductionGitState);

  await step(`Preflight ${environment}`, () =>
    run(["bun", join(opsDirectory, "scripts/check-deployment-config.ts"), environment], rootDirectory),
  );

  await step("Generate types & route trees", async () => {
    await Promise.all([
      run(["bun", "run", "types"], appDirectory("api")),
      run(["bun", join(rootDirectory, "scripts/generate-route-trees.ts")], rootDirectory),
    ]);
  });

  await step("Lint", () => run(["bun", "run", "lint"], rootDirectory));

  await step("Type check", () => run(["bun", "run", "check"], rootDirectory));

  await step("Unit tests", () => run(["bun", "run", "test"], rootDirectory));

  // Build each changed app once with its target environment variables before running E2E or D1 migrations.
  if (apps.has("web")) {
    await step("Build web", () =>
      run(["bun", "run", "build"], appDirectory("web"), {
        CLOUDFLARE_ENV: "",
        VITE_ADMIN_ORIGIN: "",
        VITE_API_BASE_URL: "",
        VITE_LOYALTY_POLL_MS: "",
      }),
    );
  }

  if (apps.has("admin")) {
    await step("Build admin", () =>
      run(["bun", "run", "build"], appDirectory("admin"), {
        VITE_API_BASE_URL: config.apiBaseUrl,
        VITE_DEV_FIXED_OTP: config.devFixedOtp,
      }),
    );
  }

  // Same-origin SPAs: their Workers proxy /trpc to the API through a service binding, so no API URL is baked in.
  for (const app of ["lab", "referrals"].filter((name) => apps.has(name))) {
    await step(`Build ${app}`, () => run(["bun", "run", "build"], appDirectory(app)));
  }

  if (apps.has("landing")) {
    await step("Build landing", async () => {
      if (!config.turnstileSiteKey) throw new Error("Falta turnstileSiteKey de producción en scripts/deploy.ts");
      await run(["bun", "run", "build"], appDirectory("landing"), {
        CLOUDFLARE_ENV: "production",
        PUBLIC_API_URL: config.apiBaseUrl,
        PUBLIC_TURNSTILE_SITE_KEY: config.turnstileSiteKey,
      });
    });
  }

  // E2E drives admin, the public web and the API behind them; lab, referrals and landing have no E2E coverage.
  const coveredByE2e = ["api", "web", "admin"].some((app) => apps.has(app));
  const e2eEnv: Record<string, string> = apps.has("web") ? { QMENUT_E2E_SKIP_WEB_BUILD: "1" } : {};
  if (skipE2e) console.log("\n⚠ E2E tests skipped (--skip-e2e)");
  else if (!coveredByE2e) console.log("\n· E2E omitido: solo cambian apps sin cobertura E2E (lab, referrals, landing)");
  else if (environment === "production") {
    await step("E2E tests (full)", () => run(["bun", "run", "--cwd", "e2e", "test"], rootDirectory, e2eEnv));
  } else {
    await step("E2E tests (@critical)", () =>
      run(["bun", "run", "--cwd", "e2e", "test", "--grep", "@critical"], rootDirectory, e2eEnv),
    );
  }

  await step(`D1 migrations ${environment}`, async () => {
    const flags = environment === "production" ? ["--confirm-production", ...migrationFlags] : migrationFlags;
    await run(["bun", join(opsDirectory, "scripts/apply-db-migrations.ts"), environment, ...flags], rootDirectory);
  });

  if (apps.has("api")) {
    await step("Deploy api", () =>
      run(["bun", "run", "wrangler", "deploy", "--env", environment], appDirectory("api")),
    );
  }

  // La vitrina de la landing de producción usa los tenants de desarrollo.
  // One environment-agnostic web bundle deploys to both Workers via per-environment Wrangler configs.
  if (apps.has("web")) {
    if (environment === "production") {
      await step("Deploy development web previews", () =>
        run(
          ["bun", "run", "wrangler", "deploy", "--config", "dist/server/wrangler.development.json"],
          appDirectory("web"),
        ),
      );
    }
    await step("Deploy web", () =>
      run(
        ["bun", "run", "wrangler", "deploy", "--config", `dist/server/wrangler.${environment}.json`],
        appDirectory("web"),
      ),
    );
  }

  if (apps.has("admin")) {
    await step("Deploy admin", () =>
      run(["bun", "run", "wrangler", "deploy", "--env", environment], appDirectory("admin")),
    );
  }

  for (const app of ["lab", "referrals"].filter((name) => apps.has(name))) {
    await step(`Deploy ${app}`, () =>
      run(["bun", "run", "wrangler", "deploy", "--env", environment], appDirectory(app)),
    );
  }

  if (apps.has("landing")) {
    await step("Deploy landing", () =>
      run(["bun", "run", "wrangler", "deploy"], appDirectory("landing"), { CLOUDFLARE_ENV: "production" }),
    );
  }

  // HEAD, not the working tree: uncommitted development changes get redeployed next time, never skipped.
  const dirty = (await $`git status --porcelain`.text()).trim() ? " + cambios sin commitear" : "";
  await $`git tag -f -a ${DEPLOYED_TAG} -m ${branch + dirty} HEAD`.quiet();
  console.log(`\n✓ Deploy ${environment} completado: ${branch}${dirty} (${DEPLOYED_TAG} → HEAD)`);
} catch (error) {
  fail(`\n✗ Deploy ${environment} falló: ${error instanceof Error ? error.message : String(error)}`);
}
