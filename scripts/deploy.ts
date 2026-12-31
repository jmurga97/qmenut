// Orquestador de deploy a producción, único camino a Cloudflare (sin Workers Builds ni CI):
// git → preflight → codegen → lint → type check → unit tests → build (apps cambiadas, 1x) → E2E → migraciones D1 → deploy.
//
//   bun run deploy --production [--allow-data-loss] [--auto-rollback] [--skip-e2e] [--all] [--plan]
//
// Solo despliega las apps cuyo código cambió desde el último deploy correcto (tag local
// deployed/production). Sin tag, o con --all, despliega todo. --plan solo muestra qué desplegaría.
//
// El primer paso que falla detiene todo. Production sale solo de main limpio e igual a origin/main,
// y corre la E2E completa. Escribir --production auto-confirma las migraciones D1.

import { readFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";

import { $ } from "bun";

const KNOWN_FLAGS = new Set(["--production", "--allow-data-loss", "--auto-rollback", "--skip-e2e", "--all", "--plan"]);
const MIGRATION_FLAGS = new Set(["--allow-data-loss", "--auto-rollback"]);

const rootDirectory = resolve(import.meta.dir, "..");

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function parseArguments(arguments_: string[]): {
  deployAll: boolean;
  migrationFlags: string[];
  planOnly: boolean;
  skipE2e: boolean;
} {
  const unknown = arguments_.filter((argument) => !KNOWN_FLAGS.has(argument));
  if (unknown.length > 0) fail(`Argumentos desconocidos: ${unknown.join(", ")}`);

  const planOnly = arguments_.includes("--plan");
  if (!planOnly && !arguments_.includes("--production")) {
    fail("Usage: bun run deploy --production [--allow-data-loss] [--auto-rollback] [--skip-e2e] [--all] [--plan]");
  }

  return {
    deployAll: arguments_.includes("--all"),
    migrationFlags: arguments_.filter((argument) => MIGRATION_FLAGS.has(argument)),
    planOnly,
    skipE2e: arguments_.includes("--skip-e2e"),
  };
}

async function readProductionApiBaseUrl(): Promise<string> {
  const config = Bun.JSONC.parse(await readFile(join(rootDirectory, "apps", "api", "wrangler.jsonc"), "utf8")) as {
    env?: { production?: { vars?: { BETTER_AUTH_URL?: string } } };
  };
  const apiBaseUrl = config.env?.production?.vars?.BETTER_AUTH_URL?.trim();
  if (!apiBaseUrl) {
    throw new Error("apps/api/wrangler.jsonc no define env.production.vars.BETTER_AUTH_URL");
  }
  return apiBaseUrl;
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

const { deployAll, migrationFlags, planOnly, skipE2e } = parseArguments(process.argv.slice(2));
const appDirectory = (name: string) => join(rootDirectory, "apps", name);

const APPS = ["api", "web", "admin"];
const DEPLOYED_TAG = "deployed/production";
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

// Apps whose bundle can differ from the last successful deploy. Errs towards deploying.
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
  console.log(`\n· Ahora en production: ${await describeDeployed()}`);
  console.log(`· Vas a desplegar: ${branch}`);

  const apps = await appsToDeploy();
  if (apps.size === 0) {
    console.log(`\n✓ Nada que desplegar: sin cambios de código desde ${DEPLOYED_TAG}`);
    process.exit(0);
  }
  console.log(`\n▶ Apps a desplegar (production): ${[...apps].join(", ")}`);
  if (planOnly) process.exit(0);

  await step("Git state", assertProductionGitState);

  await step("Preflight production", () =>
    run(["bun", join(rootDirectory, "scripts/check-deployment-config.ts")], rootDirectory),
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
    const apiBaseUrl = await readProductionApiBaseUrl();
    await step("Build admin", () =>
      run(["bun", "run", "build"], appDirectory("admin"), {
        VITE_API_BASE_URL: apiBaseUrl,
        VITE_DEV_FIXED_OTP: "",
      }),
    );
  }

  const e2eEnv: Record<string, string> = apps.has("web") ? { QMENUT_E2E_SKIP_WEB_BUILD: "1" } : {};
  if (skipE2e) console.log("\n⚠ E2E tests skipped (--skip-e2e)");
  else await step("E2E tests (full)", () => run(["bun", "run", "--cwd", "e2e", "test"], rootDirectory, e2eEnv));

  await step("D1 migrations production", () =>
    run(
      ["bun", join(rootDirectory, "scripts/apply-db-migrations.ts"), "--confirm-production", ...migrationFlags],
      rootDirectory,
    ),
  );

  if (apps.has("api")) {
    await step("Deploy api", () =>
      run(["bun", "run", "wrangler", "deploy", "--env", "production"], appDirectory("api")),
    );
  }

  if (apps.has("web")) {
    await step("Deploy web", () =>
      run(
        ["bun", "run", "wrangler", "deploy", "--config", "dist/server/wrangler.production.json"],
        appDirectory("web"),
      ),
    );
  }

  if (apps.has("admin")) {
    await step("Deploy admin", () =>
      run(["bun", "run", "wrangler", "deploy", "--env", "production"], appDirectory("admin")),
    );
  }

  await $`git tag -f -a ${DEPLOYED_TAG} -m ${branch} HEAD`.quiet();
  console.log(`\n✓ Deploy production completado: ${branch} (${DEPLOYED_TAG} → HEAD)`);
} catch (error) {
  fail(`\n✗ Deploy production falló: ${error instanceof Error ? error.message : String(error)}`);
}
