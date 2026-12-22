import { expect, test } from "../../fixtures/test";

import type { Page } from "@playwright/test";

// fine.localhost is the seeded pickup tenant; seed-e2e.sql opens it all day so the flow runs on any day.
const FINE = "http://fine.localhost:4011/es/";

async function placeOrder(diner: Page, payment: "Online con tarjeta" | "Al recoger") {
  const name = `Cliente E2E ${crypto.randomUUID().slice(0, 8)}`;
  await diner.goto(FINE);
  await diner.getByRole("button", { name: "Añadir · Pan de queso" }).first().click();
  // Pan de queso has an optional extra, so "+" opens the dish sheet instead of adding it bare.
  await diner.getByRole("button", { name: /^Añadir · [\d,]+ €$/ }).click();
  await diner
    .getByRole("link", { name: /Ver pedido/ })
    .first()
    .click();
  await diner.getByLabel("Nombre").fill(name);
  await diner.getByLabel("Teléfono").fill("600111222");
  await diner.getByLabel("Email").fill(`${crypto.randomUUID()}.e2e@test.local`);
  await diner.getByRole("radio", { name: payment }).check();
  await diner.getByRole("button", { name: payment === "Al recoger" ? "Enviar pedido" : "Pagar" }).click();
  return name;
}

const status = (diner: Page, label: string) => diner.getByRole("heading", { level: 2, name: label });

/** Staff answer from the admin board; a ticket is found by the diner's unique name. */
async function ticket(staff: Page, name: string) {
  await staff.goto("/pedidos/");
  return staff.locator("article").filter({ hasText: name });
}

/** A phone-sized board shows one stage at a time: follow the ticket to the stage it moves to. */
async function answer(staff: Page, input: { name: string; action: string; next: string }) {
  await staff
    .locator("article")
    .filter({ hasText: input.name })
    .getByRole("button", { name: input.action, exact: true })
    .click();
  const tab = staff.getByRole("button", { name: new RegExp(`^${input.next} ·`) });
  if (await tab.isVisible()) await tab.click();
}

test("diner pays online and staff take the order to collection @critical", async ({ diner, fineOwner }) => {
  const name = await placeOrder(diner, "Online con tarjeta");
  await expect(diner.getByRole("heading", { name: "Pago simulado" })).toBeVisible();
  await diner.getByRole("button", { name: "Pagar", exact: true }).click();
  await expect(status(diner, "Recibido")).toBeVisible();
  // The nav always links the cart; an emptied cart drops its count and the cart bar.
  await expect(diner.getByRole("link", { name: /^Ver pedido.+/ })).toHaveCount(0);

  const order = await ticket(fineOwner, name);
  await expect(order).toContainText("Pago online");
  await answer(fineOwner, { name, action: "Aceptar", next: "En preparación" });
  await expect(order).toContainText("Pagado");
  await diner.reload();
  await expect(status(diner, "En preparación")).toBeVisible();
  await expect(diner.getByRole("button", { name: "Cancelar pedido" })).toHaveCount(0);

  await answer(fineOwner, { name, action: "Listo", next: "Listos" });
  await diner.reload();
  await expect(status(diner, "Listo para recoger")).toBeVisible();

  await answer(fineOwner, { name, action: "Entregado", next: "Nuevos" });
  await expect(order.locator("header")).toContainText("Entregado");
  await diner.reload();
  await expect(status(diner, "Recogido")).toBeVisible();
});

test("a failed online payment never reaches staff and keeps the cart @critical", async ({ diner, fineOwner }) => {
  const name = await placeOrder(diner, "Online con tarjeta");
  await diner.getByRole("button", { name: "Fallar", exact: true }).click();
  await expect(status(diner, "Pago sin completar")).toBeVisible();
  await expect(diner.getByRole("link", { name: "Retomar pago" })).toBeVisible();
  await diner.getByRole("button", { name: "Descartar" }).click();
  await expect(diner.getByRole("heading", { name: "Ver pedido", exact: true })).toBeVisible();
  await expect(diner.getByText("Pan de queso", { exact: true })).toBeVisible();
  await fineOwner.goto("/pedidos/");
  await expect(fineOwner.getByRole("heading", { name: /Nuevos/ })).toBeVisible();
  await expect(fineOwner.getByText(name)).toHaveCount(0);
});

test("diner pays at pickup and cancels before staff answer", async ({ diner, fineOwner }) => {
  const name = await placeOrder(diner, "Al recoger");
  await expect(status(diner, "Recibido")).toBeVisible();
  const order = await ticket(fineOwner, name);
  await expect(order).toContainText("Paga al recoger");
  diner.once("dialog", (dialog) => void dialog.accept());
  await diner.getByRole("button", { name: "Cancelar pedido" }).click();
  await expect(status(diner, "Cancelado")).toBeVisible();
  await fineOwner.reload();
  await expect(order.locator("header")).toContainText("Cancelado");
});
