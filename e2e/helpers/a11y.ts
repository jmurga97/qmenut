import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";

import type { Page } from "@playwright/test";

export async function expectNoSeriousA11yViolations(page: Page): Promise<void> {
  // Axe measures contrast as painted: mid fade-in text is translucent and fails. Infinite ones (spinners) never end.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
  const results = await new AxeBuilder({ page }).analyze();
  const violations = results.violations.filter(
    (violation) => violation.impact === "serious" || violation.impact === "critical",
  );

  expect(violations, JSON.stringify(violations, null, 2)).toEqual([]);
}
