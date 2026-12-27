import { signLoyaltyToken } from "../../../apps/api/src/lib/loyalty/token";
import { getVenueCode, VENUE_CODE_WINDOW_MS } from "../../../apps/api/src/lib/loyalty/venue-code";
import { expect, test } from "../../fixtures/test";
import {
  callPublicTrpc,
  callPublicTrpcMutation,
  callTrpcMutation,
  callTrpcQuery,
  getTrpcData,
} from "../../helpers/trpc";

const LOYALTY_SECRET = "qmenut-e2e-loyalty-token-secret-2026-change-before-deploy";

test("requires current consent before an existing loyalty card can operate", async ({ request }) => {
  const legacyToken = await signLoyaltyToken({
    secret: LOYALTY_SECRET,
    payload: { v: 1, t: "card", cid: "customer_legacy_consent", rid: "rest_tapas" },
  });

  const peek = await callPublicTrpc(request, "loyalty.getCard", {
    host: "tapas.localhost",
    cardToken: legacyToken,
  });
  expect(peek, peek.body).toMatchObject({ ok: true, status: 200 });
  expect(getTrpcData<{ card: { email: string }; consentRequired: boolean }>(peek)).toMatchObject({
    consentRequired: true,
    card: { email: "l***@test.local" },
  });

  const blockedWrite = await callPublicTrpcMutation(request, "loyalty.requestStamps", {
    host: "tapas.localhost",
    cardToken: legacyToken,
    venueCode: "0000",
    quantity: 1,
  });
  expect(blockedWrite, blockedWrite.body).toMatchObject({ ok: false, status: 403 });

  const wrongEmail = await callPublicTrpcMutation(request, "loyalty.acceptConsent", {
    cardToken: legacyToken,
    consentAccepted: true,
    host: "tapas.localhost",
    email: "wrong.e2e@test.local",
  });
  expect(wrongEmail, wrongEmail.body).toMatchObject({ ok: false, status: 403 });

  const accepted = await callPublicTrpcMutation(request, "loyalty.acceptConsent", {
    cardToken: legacyToken,
    consentAccepted: true,
    host: "tapas.localhost",
    email: "legacy-consent.e2e@test.local",
  });
  expect(accepted, accepted.body).toMatchObject({ ok: true, status: 200 });

  const card = await callPublicTrpc(request, "loyalty.getCard", {
    host: "tapas.localhost",
    cardToken: legacyToken,
  });
  expect(card, card.body).toMatchObject({ ok: true, status: 200 });
  expect(getTrpcData<{ card: { email: string }; consentRequired: boolean }>(card)).toMatchObject({
    consentRequired: false,
    card: { email: "legacy-consent.e2e@test.local" },
  });
});

test("runs the diner-to-admin loyalty journey and enforces venue-code throttling", async ({ page, request }) => {
  const venueResponse = await callTrpcQuery(page, "admin.loyalty.venueCode", { branchId: "branch_tapas" });
  const venue = getTrpcData<{ code: string; expiresAt: number }>(venueResponse);

  await page.goto("http://tapas.localhost:4011/es/puntos?utm_source=qr", { waitUntil: "networkidle" });
  await page.getByRole("textbox", { name: "Email", exact: true }).fill("journey.e2e@test.local");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: /Crear mi tarjeta/ }).click();
  await expect(page.getByText("journey.e2e@test.local")).toBeVisible();
  await page.getByRole("button", { name: "Pedir sellos" }).click();
  await page.getByRole("button", { name: "Un sello más" }).click();
  await page.getByRole("button", { name: "Un sello más" }).click();
  await page.getByLabel("Código de sala de cuatro dígitos").fill(venue.code);
  await expect(page.getByText("3 pendientes", { exact: true })).toBeVisible();
  await page.goto("http://localhost:5174/loyalty", { waitUntil: "domcontentloaded" });

  const stampRequests = await callTrpcQuery(page, "admin.loyalty.pendingStampRequests", { branchId: "branch_tapas" });
  const stampRequest = getTrpcData<Array<{ email: string; id: string; claimedQuantity: number }>>(stampRequests).find(
    (entry) => entry.email === "journey.e2e@test.local",
  );
  expect(stampRequest?.claimedQuantity).toBe(3);
  const acceptedStamps = await callTrpcMutation(page, "admin.loyalty.acceptStampRequest", {
    requestId: stampRequest?.id,
    quantity: 2,
  });
  expect(acceptedStamps, acceptedStamps.body).toMatchObject({ ok: true, status: 200 });
  const answeredTwice = await callTrpcMutation(page, "admin.loyalty.declineStampRequest", {
    requestId: stampRequest?.id,
  });
  expect(answeredTwice, answeredTwice.body).toMatchObject({ ok: false, status: 409 });
  await page.goto("http://tapas.localhost:4011/es/puntos?utm_source=qr", { waitUntil: "networkidle" });
  await expect(page.getByText("Confirmaron 2 de 3 sellos", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Canjear" }).first().click();
  await expect(page.getByText("Esperando confirmación del personal…")).toBeVisible();

  const cardToken = await page.evaluate(() => window.localStorage.getItem("qm-loyalty-card:tapas.localhost"));
  expect(cardToken).toBeTruthy();
  await page.goto("http://localhost:5174/loyalty", { waitUntil: "domcontentloaded" });
  const pending = await callTrpcQuery(page, "admin.loyalty.pendingRedemptions");
  const redemption = getTrpcData<Array<{ email: string; id: string }>>(pending).find(
    (entry) => entry.email === "journey.e2e@test.local",
  );
  expect(redemption).toBeTruthy();

  const validated = await callTrpcMutation(page, "admin.loyalty.validateRedemption", {
    redemptionId: redemption?.id,
    branchId: "branch_tapas",
  });
  expect(validated, validated.body).toMatchObject({ ok: true, status: 200 });
  const status = await callPublicTrpc(request, "loyalty.redemptionStatus", {
    host: "tapas.localhost",
    cardToken,
    redemptionId: redemption?.id,
  });
  expect(getTrpcData<{ status: string }>(status).status).toBe("validated");

  const throttleCard = await callPublicTrpcMutation(request, "loyalty.createCard", {
    consentAccepted: true,
    host: "tapas.localhost",
    email: "throttle.e2e@test.local",
  });
  const throttleToken = getTrpcData<{ cardToken: string }>(throttleCard).cardToken;
  const codeAt = async (branchId: string, now: number) =>
    (await getVenueCode({ secret: LOYALTY_SECRET, restaurantId: "rest_tapas", branchId, now })).code;
  // Any branch's code is accepted, so a fixed "wrong" code is sometimes a live one. Skip those, now and next window.
  const live = await Promise.all(
    ["branch_tapas", "branch_her", "branch_fast", "branch_nodomain"].flatMap((branchId) =>
      [-1, 0, 1].map((offset) => codeAt(branchId, Date.now() + offset * VENUE_CODE_WINDOW_MS)),
    ),
  );
  const expired = await codeAt("branch_tapas", Date.now() - 2 * VENUE_CODE_WINDOW_MS);
  const candidates = [expired, ...Array.from({ length: 20 }, (_, index) => String(index).padStart(4, "0"))];
  const invalidCodes = candidates.filter((code) => !live.includes(code)).slice(0, 5);

  for (const venueCode of invalidCodes) {
    const wrong = await callPublicTrpcMutation(request, "loyalty.requestStamps", {
      host: "tapas.localhost",
      cardToken: throttleToken,
      venueCode,
      quantity: 1,
    });
    expect(wrong, wrong.body).toMatchObject({ ok: false, status: 400 });
  }

  const limited = await callPublicTrpcMutation(request, "loyalty.requestStamps", {
    host: "tapas.localhost",
    cardToken: throttleToken,
    venueCode: "0004",
    quantity: 1,
  });
  expect(limited, limited.body).toMatchObject({ ok: false, status: 429 });
});

test("shows the visit-us cover on /puntos when the visit does not come from the QR", async ({ page }) => {
  await page.goto("http://tapas.localhost:4011/es/puntos", { waitUntil: "networkidle" });

  await expect(page.getByRole("heading", { name: "Visítanos y gana puntos" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Email", exact: true })).toHaveCount(0);
});
