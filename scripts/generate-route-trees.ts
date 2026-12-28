// Generates fresh TanStack Router route trees without running full Vite builds.
// Used by scripts/deploy.ts before lint/check so route-tree.gen.ts is never stale across branches.

import { createRequire } from "node:module";
import { join, resolve } from "node:path";

interface RouterGeneratorModule {
  Generator: new (options: { config: unknown; root: string }) => { run(): Promise<void> };
  getConfig: (inlineConfig: Record<string, unknown>, configDirectory: string) => unknown;
}

interface RouterAppTarget {
  anchorPackage: string;
  appDir: string;
  config: Record<string, unknown>;
}

const rootDirectory = resolve(import.meta.dir, "..");

const WEB_START_FOOTER = [
  "import type { getRouter } from './router.tsx'",
  "import type { createStart } from '@tanstack/react-start'",
  "declare module '@tanstack/react-start' {",
  "  interface Register {",
  "    ssr: true",
  "    router: Awaited<ReturnType<typeof getRouter>>",
  "  }",
  "}",
].join("\n");

const TARGETS: readonly RouterAppTarget[] = [
  {
    anchorPackage: "@tanstack/react-start/package.json",
    appDir: join(rootDirectory, "apps/web"),
    config: {
      generatedRouteTree: "./src/app/route-tree.gen.ts",
      routeTreeFileFooter: [WEB_START_FOOTER],
      routesDirectory: "./src/app/routes",
      target: "react",
    },
  },
  ...(["admin", "lab", "referrals"] as const).map((app) => ({
    anchorPackage: "@tanstack/router-plugin/package.json",
    appDir: join(rootDirectory, "apps", app),
    config: {
      autoCodeSplitting: true,
      generatedRouteTree: "./src/app/route-tree.gen.ts",
      routesDirectory: "./src/app/routes",
      target: "react",
    },
  })),
];

function loadRouterGenerator(target: RouterAppTarget): RouterGeneratorModule {
  const appRequire = createRequire(join(target.appDir, "package.json"));
  const anchorPath = appRequire.resolve(target.anchorPackage);
  return createRequire(anchorPath)("@tanstack/router-generator") as RouterGeneratorModule;
}

await Promise.all(
  TARGETS.map(async (target) => {
    const { Generator, getConfig } = loadRouterGenerator(target);
    const config = getConfig(target.config, target.appDir);
    const generator = new Generator({ config, root: target.appDir });
    await generator.run();
  }),
);
