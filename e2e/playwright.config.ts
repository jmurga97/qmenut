import { fileURLToPath } from "node:url";

import { defineConfig, devices } from "@playwright/test";

// Workers find their service bindings by name in a dev registry. A private one keeps any other `wrangler dev`
// named qmenut-api (bun run dev, another worktree, a stray process) from answering the E2E web Worker.
process.env.CLOUDFLARE_DEV_REGISTRY_PATH = fileURLToPath(new URL("../.wrangler-shared/e2e-registry", import.meta.url));

const isCi = Boolean(process.env.CI);
// Loyalty screens poll every 2–15s; tests would mostly wait on those timers.
const FAST_POLL = "VITE_LOYALTY_POLL_MS=300";
// scripts/deploy.ts builds apps/web once before running E2E and sets this to avoid compiling it again.
const skipWebBuild = process.env.QMENUT_E2E_SKIP_WEB_BUILD === "1";
const webCommand = [
  ...(skipWebBuild ? [] : ["VITE_API_BASE_URL='' VITE_ADMIN_ORIGIN='' bun run --cwd ../apps/web build"]),
  "bun run --cwd ../apps/web wrangler dev --config dist/server/wrangler.local.json --port 4011 --persist-to ../api/.wrangler/state --var DISABLE_EDGE_CACHE:false --var LOYALTY_POLL_MS:300",
].join(" && ");

export default defineConfig({
  testDir: ".",
  outputDir: "test-results",
  fullyParallel: false,
  workers: 1,
  retries: isCi ? 1 : 0,
  failOnFlakyTests: isCi,
  forbidOnly: isCi,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    actionTimeout: 10_000,
    locale: "es-ES",
    navigationTimeout: 20_000,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    video: "retain-on-failure",
  },
  webServer: [
    {
      command: "bun run --cwd ../apps/api dev:e2e",
      url: "http://localhost:8787/health",
      // Never reuse `bun run dev`: it loads .dev.vars (real DeepL key, different loyalty secret).
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `VITE_PUBLIC_MENU_PORT=4011 ${FAST_POLL} bun run --cwd ../apps/admin dev`,
      url: "http://localhost:5174",
      // The dev admin previews the public menu on 5173, not on the E2E worker at 4011.
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: webCommand,
      url: "http://tapas.localhost:4011/robots.txt",
      reuseExistingServer: true,
      timeout: 180_000,
    },
  ],
  projects: [
    {
      name: "setup",
      testMatch: /setup\/auth\.setup\.ts/,
      use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:5174" },
    },
    {
      name: "admin",
      testMatch: /tests\/admin\/.*\.spec\.ts/,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        baseURL: "http://localhost:5174",
        storageState: ".auth/admin.json",
      },
    },
    {
      name: "web",
      testMatch: /tests\/web\/.*\.spec\.ts/,
      testIgnore: /tests\/web\/desktop-.*\.spec\.ts/,
      dependencies: ["setup"],
      use: { ...devices["Pixel 7"], baseURL: "http://tapas.localhost:4011", locale: "es-ES" },
    },
    {
      name: "web-desktop",
      testMatch: /tests\/web\/desktop-.*\.spec\.ts/,
      dependencies: ["setup"],
      use: { ...devices["Desktop Chrome"], baseURL: "http://tapas.localhost:4011", locale: "es-ES" },
    },
    {
      name: "cross",
      testMatch: /tests\/cross\/.*\.spec\.ts/,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        baseURL: "http://localhost:5174",
        storageState: ".auth/admin.json",
      },
    },
    ...[
      { name: "critical-webkit", device: "iPhone 13" },
      { name: "critical-firefox", device: "Desktop Firefox" },
    ].map(({ name, device }) => ({
      name,
      testMatch: /tests\/.*\.spec\.ts/,
      grep: /@critical/,
      dependencies: ["setup"],
      use: {
        ...devices[device],
        baseURL: "http://localhost:5174",
        storageState: ".auth/admin.json",
        locale: "es-ES",
      },
    })),
  ],
});
