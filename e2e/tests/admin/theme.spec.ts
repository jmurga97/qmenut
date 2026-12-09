import { expect, test } from "../../fixtures/test";
import { getContentVersion, getTenantTheme } from "../../helpers/tenant-theme-kv";
import { selectMingOption } from "../../helpers/form-controls";
import { callTrpcMutation } from "../../helpers/trpc";

function writableTheme(theme: Record<string, unknown>) {
  return {
    template: theme.template,
    primary: theme.primary,
    secondary: theme.secondary,
    tagline: theme.tagline,
    showMenuPhotos: theme.showMenuPhotos,
    showDishPhoto: theme.showDishPhoto,
    headingFont: theme.headingFont,
    bodyFont: theme.bodyFont,
    knobs: theme.knobs,
    variants: theme.variants,
  };
}

test("publishes a normalized theme through the API and the public worker", async ({ page }) => {
  const original = await getTenantTheme("tapas.localhost");
  const versionBeforeDraft = await getContentVersion("tapas.localhost");
  await page.goto("/");
  await selectMingOption(page, "Sucursal activa", "Bar La Tasca");
  await page.goto("/theme");

  const preview = page.frameLocator('iframe[title^="Vista previa móvil"]');
  const previewShell = preview.locator(".home-shell");
  const showMenuPhotos = page.getByRole("checkbox", { name: "Mostrar fotos en la carta" });
  const showDishPhoto = page.getByRole("checkbox", { name: "Mostrar foto al abrir un plato" });
  const headingFont = page.getByRole("combobox", { name: "Tipografía de títulos", exact: true });
  const bodyFont = page.getByRole("combobox", { name: "Tipografía de cuerpo", exact: true });

  await expect(page.getByText("En directo", { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(previewShell).toHaveAttribute("data-template", "tapas");

  await page.getByText("Personalizar", { exact: true }).click();
  await headingFont.click();
  await expect(page.getByRole("option", { name: "Playfair Display", exact: true })).toBeVisible();
  await expect(page.getByRole("option", { name: "DM Sans", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await bodyFont.click();
  await expect(page.getByRole("option", { name: "DM Sans", exact: true })).toBeVisible();
  await expect(page.getByRole("option", { name: "Anton", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await selectMingOption(page, "Tipografía de títulos", "Playfair Display");
  await selectMingOption(page, "Tipografía de cuerpo", "DM Sans");
  await expect
    .poll(() => previewShell.evaluate((element) => getComputedStyle(element).getPropertyValue("--qm-heading").trim()))
    .toBe("'Playfair Display',serif");
  await expect
    .poll(() => previewShell.evaluate((element) => getComputedStyle(element).getPropertyValue("--qm-body").trim()))
    .toBe("'DM Sans',sans-serif");

  // The explicit choice survives a template whose preset hides photos.
  await page.getByText("Alta cocina", { exact: true }).click();
  await expect(showMenuPhotos).toBeChecked();
  await expect(previewShell).toHaveAttribute("data-template", "fine");
  await expect(preview.locator("qm-dish-row").first().locator('[part="photo"]')).toBeVisible();

  const primaryInput = page.getByLabel("Color primario", { exact: true });
  const secondaryInput = page.getByLabel("Color secundario", { exact: true });
  const taglineInput = page.getByLabel("Eslogan", { exact: true });
  await primaryInput.fill("#D13A2F");
  await secondaryInput.fill("#FFD447");
  await taglineInput.fill("Tema E2E publicado");
  await expect(preview.getByText("Tema E2E publicado", { exact: true }).first()).toBeVisible();

  await preview.locator(".dish-trigger").first().click();
  await expect(preview.locator("qm-dish-modal").locator('[part="photo"]')).toBeVisible();

  // The modal flag is independent from the list flag and updates an already-open dish.
  await showDishPhoto.click();
  await expect(preview.locator("qm-dish-modal").locator('[part="photo"]')).toHaveCount(0);
  await preview.getByRole("button", { name: /Cerrar|Close/ }).click();

  // The explicit hidden state also survives a template whose preset shows photos.
  await showMenuPhotos.click();
  await page.getByText("Comida rápida", { exact: true }).click();
  await expect(showMenuPhotos).not.toBeChecked();
  await expect(showDishPhoto).not.toBeChecked();
  await expect(previewShell).toHaveAttribute("data-template", "fast");
  await expect(preview.locator("qm-dish-row").first().locator('[part="photo"]')).toHaveCount(0);
  await expect(primaryInput).toHaveValue("#D13A2F");
  await expect(secondaryInput).toHaveValue("#FFD447");
  await expect(taglineInput).toHaveValue("Tema E2E publicado");
  await expect(headingFont).toHaveText("Playfair Display");
  await expect(bodyFont).toHaveText("DM Sans");

  // A zone variant overrides the preset's structure in the live preview.
  await expect(preview.locator("qm-featured").first()).toHaveAttribute("layout", "stack");
  await page.getByText("Foto al lado", { exact: true }).click();
  await expect(preview.locator("qm-featured").first()).toHaveAttribute("layout", "side");

  expect(await getTenantTheme("tapas.localhost")).toEqual(original);
  expect(await getContentVersion("tapas.localhost")).toBe(versionBeforeDraft);

  await page.getByText("Guardar tema", { exact: true }).click();
  await expect(page.getByText("Tema guardado.")).toBeVisible();

  try {
    const stored = await getTenantTheme("tapas.localhost");
    expect(stored).toMatchObject({
      template: "fast",
      primary: "#D13A2F",
      secondary: "#FFD447",
      tagline: "Tema E2E publicado",
      showMenuPhotos: false,
      showDishPhoto: false,
      headingFont: "playfair-display",
      bodyFont: "dm-sans",
    });
    // Only the overrides that differ from the preset are stored.
    expect(stored.variants).toEqual({ featured: "side" });
    expect(stored.knobs).toBeUndefined();
    await expect.poll(() => getContentVersion("tapas.localhost")).not.toBe(versionBeforeDraft);

    await page.goto(`http://tapas.localhost:4011/?theme=${Date.now()}`);
    const shell = page.locator(".home-shell");
    await expect(shell).toHaveAttribute("data-template", "fast");
    await expect(page.locator("qm-featured").first()).toHaveAttribute("layout", "side");
    await expect
      .poll(() => shell.evaluate((element) => getComputedStyle(element).getPropertyValue("--qm-heading").trim()))
      .toBe("'Playfair Display',serif");
    await expect
      .poll(() => shell.evaluate((element) => getComputedStyle(element).getPropertyValue("--qm-body").trim()))
      .toBe("'DM Sans',sans-serif");
    await expect
      .poll(() => shell.evaluate((element) => getComputedStyle(element).getPropertyValue("--qm-primary").trim()))
      .not.toBe("");

    await page.goto("http://localhost:5174/");
    const noDomain = await callTrpcMutation(page, "admin.theme.save", {
      branchId: "branch_nodomain",
      config: writableTheme(stored),
    });
    expect(noDomain, noDomain.body).toMatchObject({ ok: false, status: 412 });

    await selectMingOption(page, "Sucursal activa", "Sucursal sin dominio");
    await page.goto("/theme");
    await expect(page.getByText(/El tema se guarda por dominio/)).toBeVisible();
  } finally {
    await page.goto("http://localhost:5174/");
    const restored = await callTrpcMutation(page, "admin.theme.save", {
      branchId: "branch_tapas",
      config: writableTheme(original),
    });
    expect(restored, restored.body).toMatchObject({ ok: true, status: 200 });
  }
});
