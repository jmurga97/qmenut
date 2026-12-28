import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cloudflare } from "@cloudflare/vite-plugin";
import babel from "@rolldown/plugin-babel";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig } from "vite";

import type { Plugin } from "vite";

const appDir = path.dirname(fileURLToPath(import.meta.url));
const SSR_NODE_CONDITIONS = ["node", "module", "import", "default"];
const WEB_WRANGLER_TARGETS = [
  { env: undefined, fileName: "wrangler.local.json" },
  { env: "development", fileName: "wrangler.development.json" },
  { env: "production", fileName: "wrangler.production.json" },
] as const;

// Writes flat deploy configs for local/E2E, development, and production alongside the bundle
// so one Vite build can run in E2E and deploy to both Workers without recompiling.
function emitEnvironmentWranglerConfigs(): Plugin {
  const sourceConfigPath = path.resolve(appDir, "wrangler.jsonc");

  return {
    name: "qmenut:emit-environment-wrangler-configs",
    apply: "build",
    async writeBundle() {
      if (this.environment.name !== "ssr") return;

      const outputDir = path.resolve(appDir, this.environment.config.build.outDir);
      const baseConfig = JSON.parse(fs.readFileSync(path.join(outputDir, "wrangler.json"), "utf8")) as Record<
        string,
        unknown
      >;
      const { unstable_readConfig } = await import("wrangler");

      const previousCloudflareEnv = process.env.CLOUDFLARE_ENV;
      delete process.env.CLOUDFLARE_ENV;
      try {
        for (const target of WEB_WRANGLER_TARGETS) {
          const resolved = unstable_readConfig({ config: sourceConfigPath, env: target.env }, { hideWarnings: true });
          const outputConfig: Record<string, unknown> = {
            ...resolved,
            assets: baseConfig.assets,
            main: baseConfig.main,
            no_bundle: true,
            rules: baseConfig.rules,
          };
          delete outputConfig.build;
          delete outputConfig.define;
          if (
            outputConfig.unsafe &&
            typeof outputConfig.unsafe === "object" &&
            Object.keys(outputConfig.unsafe).length === 0
          ) {
            delete outputConfig.unsafe;
          }
          fs.writeFileSync(path.join(outputDir, target.fileName), JSON.stringify(outputConfig));
        }
      } finally {
        if (previousCloudflareEnv !== undefined) {
          process.env.CLOUDFLARE_ENV = previousCloudflareEnv;
        }
      }
    },
  };
}

function ssrNodeConditions(): Plugin {
  return {
    name: "qmenut:ssr-node-conditions",
    resolveId(source) {
      if (source === "cloudflare:workers" && this.environment.name === "client") {
        // The bundler resolves dynamic imports before eliminating import.meta.env.SSR branches.
        return { id: source, external: true };
      }
    },
    configEnvironment(name, options) {
      if (name !== "ssr") {
        return;
      }

      options.resolve ??= {};
      // Mutate instead of returning a partial: Vite concatenates condition arrays when merging.
      options.resolve.conditions = [...SSR_NODE_CONDITIONS];
    },
    configResolved(config) {
      const conditions = config.environments.ssr?.resolve.conditions ?? [];

      if (conditions.includes("browser")) {
        throw new Error("The SSR environment must not resolve browser exports");
      }
    },
  };
}

export default defineConfig({
  plugins: [
    cloudflare({
      viteEnvironment: { name: "ssr" },
      // Shares the API Worker's local state so both see the same TENANT_THEME namespace.
      persistState: { path: "../api/.wrangler/state" },
    }),
    tanstackStart({
      srcDirectory: "src/app",
      router: {
        generatedRouteTree: "route-tree.gen.ts",
        routesDirectory: "routes",
      },
    }),
    react({
      include: /\/apps\/web\/src\/.*\.[jt]sx?$/,
    }),
    process.env.QMENUT_REACT_COMPILER !== "0" &&
      babel({
        presets: [reactCompilerPreset()],
        include: /\/apps\/web\/src\/.*\.[jt]sx?$/,
      }),
    ssrNodeConditions(),
    emitEnvironmentWranglerConfigs(),
  ],
  resolve: {
    alias: {
      "~": path.resolve(appDir, "./src"),
    },
    dedupe: ["react", "react-dom"],
  },
  server: {
    host: true,
    port: Number(process.env.PORT) || 5173,
    proxy: {
      "/trpc": {
        target: "http://127.0.0.1:8787",
        changeOrigin: false,
      },
    },
  },
  build: {
    // Preserve the Vite 7 browser baseline for guests on older phones.
    target: ["chrome107", "edge107", "firefox104", "safari16"],
    sourcemap: true,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "vendor-react",
              test: /node_modules\/(?:react|react-dom|scheduler|use-sync-external-store)\//,
            },
            { name: "vendor-data", test: /node_modules\/(?:@tanstack|@trpc)\// },
            { name: "vendor-i18n", test: /node_modules\/[^/]*i18next[^/]*\// },
            { name: "vendor-ui", test: /node_modules\/(?:culori|lit-html|@lit|@lit-labs)\// },
          ],
        },
      },
    },
  },
});
