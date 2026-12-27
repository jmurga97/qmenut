import { expect, test } from "../../fixtures/test";

for (const template of ["tapas", "fine", "cafe", "her", "fast"]) {
  test(`${template} loads its own fonts`, async ({ page }) => {
    await page.goto(`http://${template}.localhost:4011/`, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".home-shell")).toHaveAttribute("data-template", template);
    const fonts = page.locator('style[id^="qm-font-"]');
    await expect.poll(() => fonts.count()).toBeGreaterThan(0);
    expect(await fonts.count()).toBeLessThanOrEqual(2);
    const fontCss = await fonts.allTextContents();
    expect(fontCss.every((css) => css.includes("@font-face"))).toBe(true);
  });
}

test("the deferred dish dialog traps focus and returns it to the dish", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => customElements.get("qm-dish-row") !== undefined);
  const trigger = page.locator("button.dish-trigger").first();
  await trigger.click();
  await expect(page.getByRole("dialog").getByRole("button", { name: /Cerrar|Close/ })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(trigger).toBeFocused();
});
