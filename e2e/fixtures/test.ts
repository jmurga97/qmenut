import { expect, test as base } from "@playwright/test";

import { expectOtpValue } from "../helpers/form-controls";

import type { Browser, Page } from "@playwright/test";

async function blockPlaceholderImages(page: Page): Promise<void> {
  await page.route(/^https:\/\/picsum\.photos\//, (route) => route.abort());
}

interface AuthenticatedPageInput {
  browser: Browser;
  email: string;
  use: (page: Page) => Promise<void>;
}

async function useAuthenticatedPage({ browser, email, use }: AuthenticatedPageInput): Promise<void> {
  const context = await browser.newContext({
    baseURL: "http://localhost:5174",
    storageState: { cookies: [], origins: [] },
  });
  const page = await context.newPage();
  await blockPlaceholderImages(page);
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByRole("button", { name: "Continuar" }).click();
  await expectOtpValue(page, "000000");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/(?:\?.*)?$/);

  try {
    await use(page);
  } finally {
    await context.close();
  }
}

type RoleFixtures = {
  adminRole: Page;
  fineOwner: Page;
  staff: Page;
  diner: Page;
  cleanup: Array<() => Promise<void>>;
};

function authenticatedFixture(email: string) {
  return async ({ browser }: { browser: Browser }, use: (page: Page) => Promise<void>) =>
    useAuthenticatedPage({ browser, email, use });
}

/** Keeps browser navigation independent from the remote placeholder-image service. */
export const test = base.extend<RoleFixtures>({
  cleanup: async ({ page: _page }, use) => {
    const actions: Array<() => Promise<void>> = [];
    await use(actions);
    const failures: unknown[] = [];
    for (const action of actions.toReversed()) {
      try {
        await action();
      } catch (error) {
        failures.push(error);
      }
    }
    expect(failures, "test data cleanup must succeed").toEqual([]);
  },
  diner: async ({ browser }, use, testInfo) => {
    const context = await browser.newContext({
      ...testInfo.project.use,
      baseURL: "http://tapas.localhost:4011",
      locale: "es-ES",
      storageState: { cookies: [], origins: [] },
    });
    const page = await context.newPage();
    await blockPlaceholderImages(page);
    try {
      await use(page);
    } finally {
      await context.close();
    }
  },
  page: async ({ page }, use) => {
    await blockPlaceholderImages(page);
    await use(page);
  },
  adminRole: authenticatedFixture("admin.e2e@test.local"),
  fineOwner: authenticatedFixture("owner.fine@test.local"),
  staff: authenticatedFixture("staff.e2e@test.local"),
});

export { expect };
