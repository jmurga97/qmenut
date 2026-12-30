import { branchOrderingSettings, orders } from "@qmenut/db/schema/ordering";
import { restaurantStripeAccounts } from "@qmenut/db/schema/restaurants";
import { afterEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import Stripe from "stripe";

import { expireDue } from "./lifecycle";
import {
  createApiHarness,
  expectTrpcError,
  extractRequestUrl,
  safeTestTimeZone,
  seedAllDaySchedules,
  seedTenant,
} from "../../test-helpers/api-test-harness";
import { connectWebhook } from "../payments/connect-webhook";

import type { ApiTestHarness, SeededTenant } from "../../test-helpers/api-test-harness";

async function seedOrderingBranch({
  harness,
  id,
  countryCode = "ESP",
  sourceCurrency = "EUR",
  payOnline = false,
  payInPerson = true,
  reportedMethods = null,
  stripeAccountId,
}: {
  harness: ApiTestHarness;
  id: string;
  countryCode?: string;
  sourceCurrency?: string;
  payOnline?: boolean;
  payInPerson?: boolean;
  reportedMethods?: { zelle?: { email: string } } | null;
  stripeAccountId?: string;
}): Promise<{ tenant: SeededTenant; dishId: string }> {
  const { db } = harness;
  const tenant = await seedTenant({
    db,
    id,
    countryCode,
    sourceCurrency,
    timezone: safeTestTimeZone(),
  });
  await seedAllDaySchedules({ db, branchId: tenant.branchId });
  if (stripeAccountId) {
    await db.insert(restaurantStripeAccounts).values({
      restaurantId: tenant.restaurantId,
      stripeAccountId,
      status: "connected",
    });
  }
  await db.insert(branchOrderingSettings).values({
    branchId: tenant.branchId,
    restaurantId: tenant.restaurantId,
    accessGranted: true,
    grantedAt: Date.now(),
    isEnabled: true,
    payOnline,
    payInPerson,
    reportedMethods,
    prepMinutes: 15,
  });

  const owner = harness.caller({ session: tenant.owner.session });
  const cat = await owner.admin.menu.categories.create({
    branchId: tenant.branchId,
    data: { name: "Principales", position: 0, isActive: true, recurringStartMinute: null, recurringEndMinute: null },
  });
  const dish = await owner.admin.menu.dishes.create({
    branchId: tenant.branchId,
    data: {
      categoryId: cat.id,
      name: "Hamburguesa",
      price: 1200,
      position: 0,
      isActive: true,
      isRecommended: false,
      isFeatured: false,
    },
  });

  return { tenant, dishId: dish.id };
}

async function placeInPerson({
  harness,
  tenant,
  dishId,
  email,
}: {
  harness: ApiTestHarness;
  tenant: SeededTenant;
  dishId: string;
  email: string;
}) {
  await harness.caller().ordering.place({
    host: tenant.host,
    lines: [{ dishId, optionIds: [], extraIds: [], quantity: 1 }],
    pickup: { kind: "asap" },
    contact: { name: "Cliente", phone: "611222333", email },
    fulfillment: "pickup",
    payment: { option: "in_person" },
    expectedTotal: 1200,
    locale: "es",
  });
  const row = await harness.db.select().from(orders).where(eq(orders.contactEmail, email)).get();
  if (!row) throw new Error("Expected placed order");
  return row;
}

describe("pickup ordering state machine and payments", () => {
  let harness: ApiTestHarness | null = null;
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    harness?.close();
    harness = null;
  });

  test("in-person order walks received -> accepted (with moved pickup) -> ready -> collected and blocks invalid jumps", async () => {
    harness = createApiHarness();
    const { db, sentEmails } = harness;
    const { tenant, dishId } = await seedOrderingBranch({ harness, id: "ord_happy" });

    const staff = harness.caller({ session: tenant.owner.session });
    const guest = harness.caller();

    // Rejects tampered expectedTotal before creating an order.
    await expectTrpcError({
      promise: guest.ordering.place({
        host: tenant.host,
        lines: [{ dishId, optionIds: [], extraIds: [], quantity: 2 }],
        pickup: { kind: "asap" },
        contact: { name: "Luis", phone: "612345678", email: "luis@test.local" },
        fulfillment: "pickup",
        payment: { option: "in_person" },
        expectedTotal: 100,
        locale: "es",
      }),
      code: "BAD_REQUEST",
      message: "PRICE_CHANGED",
    });

    // Place valid in-person order for 2 x 1200 = 2400.
    const placed = await guest.ordering.place({
      host: tenant.host,
      lines: [{ dishId, optionIds: [], extraIds: [], quantity: 2 }],
      pickup: { kind: "asap" },
      contact: { name: "Luis", phone: "612345678", email: "luis@test.local" },
      fulfillment: "pickup",
      payment: { option: "in_person" },
      expectedTotal: 2400,
      locale: "es",
    });
    expect(placed.status).toBe("received");
    expect(placed.number).toBe(1);

    const row1 = await db.select().from(orders).where(eq(orders.branchId, tenant.branchId)).get();
    if (!row1) throw new Error("Expected placed order");
    expect(row1.paidAt).toBeNull();
    expect(row1.contactPhone).toBe("+34612345678");

    // Cannot jump directly from received to ready, collected, not_collected, or staff cancel.
    await expectTrpcError({
      promise: staff.admin.ordering.markReady({ branchId: tenant.branchId, id: row1.id }),
      code: "CONFLICT",
    });
    await expectTrpcError({
      promise: staff.admin.ordering.markCollected({ branchId: tenant.branchId, id: row1.id }),
      code: "CONFLICT",
    });
    await expectTrpcError({
      promise: staff.admin.ordering.markNotCollected({ branchId: tenant.branchId, id: row1.id }),
      code: "CONFLICT",
    });
    await expectTrpcError({
      promise: staff.admin.ordering.cancel({ branchId: tenant.branchId, id: row1.id }),
      code: "CONFLICT",
    });

    // Invalid pickup shift (+15 min instead of +10/+20/+30) is rejected.
    await expectTrpcError({
      promise: staff.admin.ordering.accept({
        branchId: tenant.branchId,
        id: row1.id,
        pickupAt: row1.pickupAt + 15 * 60_000,
      }),
      code: "BAD_REQUEST",
      message: "INVALID_TIME",
    });

    // Accept and shift pickup by +20 min -> sets acceptedAt, clears isAsap, emails order-time-changed, still unpaid.
    const shiftedPickup = row1.pickupAt + 20 * 60_000;
    await staff.admin.ordering.accept({ branchId: tenant.branchId, id: row1.id, pickupAt: shiftedPickup });

    const acceptedRow = await db.select().from(orders).where(eq(orders.id, row1.id)).get();
    expect(acceptedRow?.status).toBe("accepted");
    expect(acceptedRow?.pickupAt).toBe(shiftedPickup);
    expect(acceptedRow?.isAsap).toBe(false);
    expect(acceptedRow?.acceptedAt).not.toBeNull();
    expect(acceptedRow?.paidAt).toBeNull();
    expect(sentEmails.some((e) => e.subject.startsWith("Tu pedido tiene nueva hora"))).toBe(true);

    // Guest can no longer cancel once accepted; staff cannot collect before ready.
    await expectTrpcError({
      promise: guest.ordering.cancel({ host: tenant.host, token: placed.token }),
      code: "CONFLICT",
    });
    await expectTrpcError({
      promise: staff.admin.ordering.markCollected({ branchId: tenant.branchId, id: row1.id }),
      code: "CONFLICT",
    });

    // Mark ready -> sets readyAt and emails order-ready.
    await staff.admin.ordering.markReady({ branchId: tenant.branchId, id: row1.id });
    const readyRow = await db.select().from(orders).where(eq(orders.id, row1.id)).get();
    expect(readyRow?.status).toBe("ready");
    expect(readyRow?.readyAt).not.toBeNull();
    expect(sentEmails.some((e) => e.subject.startsWith("Tu pedido está listo"))).toBe(true);

    // Mark collected -> closes order and sets paidAt for in-person payment.
    await staff.admin.ordering.markCollected({ branchId: tenant.branchId, id: row1.id });
    const collectedRow = await db.select().from(orders).where(eq(orders.id, row1.id)).get();
    expect(collectedRow?.status).toBe("collected");
    expect(collectedRow?.closedAt).not.toBeNull();
    expect(collectedRow?.paidAt).not.toBeNull();

    // Terminal state rejects any further transition.
    await expectTrpcError({
      promise: staff.admin.ordering.cancel({ branchId: tenant.branchId, id: row1.id }),
      code: "CONFLICT",
    });
    await expectTrpcError({
      promise: staff.admin.ordering.markNotCollected({ branchId: tenant.branchId, id: row1.id }),
      code: "CONFLICT",
    });
  });

  test("guest cancellation works in received, and Venezuelan reported payments set paidAt on accept without Stripe refund", async () => {
    harness = createApiHarness();
    const { db } = harness;
    const { tenant, dishId } = await seedOrderingBranch({
      harness,
      id: "ord_ven",
      countryCode: "VEN",
      sourceCurrency: "USD",
      payInPerson: true,
      reportedMethods: { zelle: { email: "pagos@restaurante.ve" } },
    });

    const staff = harness.caller({ session: tenant.owner.session });
    const guest = harness.caller();

    // Order 1: guest cancels while received.
    const o1 = await guest.ordering.place({
      host: tenant.host,
      lines: [{ dishId, optionIds: [], extraIds: [], quantity: 1 }],
      pickup: { kind: "asap" },
      contact: { name: "Carlos", phone: "04141234567", email: "carlos@test.local" },
      fulfillment: "pickup",
      payment: { option: "in_person" },
      expectedTotal: 1200,
      locale: "es",
    });
    await guest.ordering.cancel({ host: tenant.host, token: o1.token });
    const o1State = await guest.ordering.get({ host: tenant.host, token: o1.token });
    expect(o1State.status).toBe("cancelled");
    expect(o1State.canCancel).toBe(false);

    // Order 2: reported Zelle payment -> paidAt set on accept, refundedAt stays null on staff cancel.
    const o2 = await guest.ordering.place({
      host: tenant.host,
      lines: [{ dishId, optionIds: [], extraIds: [], quantity: 1 }],
      pickup: { kind: "asap" },
      contact: { name: "María", phone: "04149876543", email: "maria@test.local" },
      fulfillment: "pickup",
      payment: { option: "reported", method: "zelle", reference: "ZELLE-9988" },
      expectedTotal: 1200,
      locale: "es",
    });
    const o2Row = await db.select().from(orders).where(eq(orders.contactEmail, "maria@test.local")).get();
    if (!o2Row) throw new Error("Expected reported order");
    expect(o2Row.contactPhone).toBe("+584149876543");
    expect(o2Row.paidAt).toBeNull();

    await staff.admin.ordering.accept({ branchId: tenant.branchId, id: o2Row.id });
    const accepted = await db.select().from(orders).where(eq(orders.id, o2Row.id)).get();
    expect(accepted?.status).toBe("accepted");
    expect(accepted?.paidAt).not.toBeNull();

    await staff.admin.ordering.cancel({ branchId: tenant.branchId, id: o2Row.id });
    const cancelled = await db.select().from(orders).where(eq(orders.id, o2Row.id)).get();
    expect(cancelled?.status).toBe("cancelled");
    expect(cancelled?.cancelledBy).toBe("staff");
    expect(cancelled?.refundedAt).toBeNull();
    const o2Guest = await guest.ordering.get({ host: tenant.host, token: o2.token });
    expect(o2Guest.status).toBe("cancelled");
  });

  test("online Stripe order authorizes via Connect webhook, captures on accept, refunds on cancel, and handles lost holds", async () => {
    harness = createApiHarness();
    const { db, env } = harness;
    const stripeAccountId = "acct_connected_test_1";
    const { tenant, dishId } = await seedOrderingBranch({
      harness,
      id: "ord_online",
      payOnline: true,
      payInPerson: false,
      stripeAccountId,
    });

    const staff = harness.caller({ session: tenant.owner.session });
    const guest = harness.caller();

    const stripeCalls: { path: string; body: string; account: string | null }[] = [];
    let captureShouldFailAsCanceled = false;
    let amountCapturable = 1200;
    let currentOrderId = "";

    globalThis.fetch = (async (input, init) => {
      const parsed = new URL(extractRequestUrl(input));
      const method = init?.method ?? "GET";
      const body = typeof init?.body === "string" ? init.body : "";
      const account = new Headers(init?.headers).get("stripe-account");
      stripeCalls.push({ path: parsed.pathname, body, account });

      if (method === "POST" && parsed.pathname === "/v1/checkout/sessions") {
        return Response.json({
          id: `cs_${currentOrderId || "1"}`,
          object: "checkout.session",
          url: "https://checkout.stripe.test/pay/cs_1",
          status: "open",
        });
      }
      if (method === "GET" && parsed.pathname.startsWith("/v1/payment_intents/")) {
        const intentId = parsed.pathname.split("/").pop() ?? "pi_1";
        return Response.json({
          id: intentId,
          object: "payment_intent",
          status: captureShouldFailAsCanceled ? "canceled" : "requires_capture",
          amount_capturable: amountCapturable,
          currency: "eur",
          metadata: { orderId: currentOrderId },
        });
      }
      if (method === "POST" && parsed.pathname.endsWith("/capture")) {
        if (captureShouldFailAsCanceled) {
          return Response.json(
            { error: { message: "PaymentIntent was canceled", type: "invalid_request_error" } },
            { status: 400 },
          );
        }
        return Response.json({ id: "pi_1", object: "payment_intent", status: "succeeded" });
      }
      if (method === "POST" && parsed.pathname.endsWith("/cancel")) {
        return Response.json({ id: "pi_1", object: "payment_intent", status: "canceled" });
      }
      if (method === "POST" && parsed.pathname === "/v1/refunds") {
        return Response.json({ id: "re_1", object: "refund", status: "succeeded" });
      }
      throw new Error(`Unexpected Stripe fetch: ${method} ${parsed.pathname}`);
    }) as typeof fetch;

    // 1. Place online order -> starts in awaiting_payment with hidden placeholder number (null).
    const placed = await guest.ordering.place({
      host: tenant.host,
      lines: [{ dishId, optionIds: [], extraIds: [], quantity: 1 }],
      pickup: { kind: "asap" },
      contact: { name: "Elena", phone: "600111222", email: "elena@test.local" },
      fulfillment: "pickup",
      payment: { option: "online" },
      expectedTotal: 1200,
      locale: "es",
    });
    expect(placed.status).toBe("awaiting_payment");
    expect(placed.number).toBeNull();
    expect(placed.checkoutUrl).toBe("https://checkout.stripe.test/pay/cs_1");

    const awaitingRow = await db.select().from(orders).where(eq(orders.branchId, tenant.branchId)).get();
    if (!awaitingRow) throw new Error("Expected awaiting_payment order");
    currentOrderId = awaitingRow.id;
    expect(awaitingRow.number).toBeLessThanOrEqual(0);

    // The guest is charged the order total, on hold until staff accept, with qmenut's 4% fee.
    const session = new URLSearchParams(stripeCalls.find((c) => c.path === "/v1/checkout/sessions")?.body);
    expect(session.get("line_items[0][price_data][unit_amount]")).toBe("1200");
    expect(session.get("line_items[0][quantity]")).toBe("1");
    expect(session.get("payment_intent_data[capture_method]")).toBe("manual");
    expect(session.get("payment_intent_data[application_fee_amount]")).toBe("48");

    // 2. Connect webhook from WRONG Stripe account is ignored (order stays awaiting_payment).
    const signConnectEvent = async (event: Record<string, unknown>) => {
      const payload = JSON.stringify(event);
      const sig = await Stripe.webhooks.generateTestHeaderStringAsync({
        payload,
        secret: env.STRIPE_CONNECT_WEBHOOK_SECRET ?? "",
        cryptoProvider: Stripe.createSubtleCryptoProvider(),
      });
      return new Request("https://api.qmenut.app/webhooks/stripe-connect", {
        method: "POST",
        headers: { "content-type": "application/json", "stripe-signature": sig },
        body: payload,
      });
    };

    const wrongAcctReq = await signConnectEvent({
      id: "evt_wrong_acct",
      object: "event",
      account: "acct_some_other_restaurant",
      type: "checkout.session.completed",
      data: {
        object: {
          id: awaitingRow.stripeCheckoutSessionId,
          object: "checkout.session",
          status: "complete",
          payment_intent: "pi_1",
          metadata: { orderId: awaitingRow.id },
        },
      },
    });
    const wrongAcctRes = await connectWebhook({ db, env, request: wrongAcctReq });
    expect(wrongAcctRes.status).toBe(200);
    const afterWrongAcct = await db.select().from(orders).where(eq(orders.id, awaitingRow.id)).get();
    expect(afterWrongAcct?.status).toBe("awaiting_payment");

    // 3. Connect webhook from the branch's connected account authorizes order -> received with number 1.
    const completedEvent = {
      id: "evt_ok_acct",
      object: "event",
      account: stripeAccountId,
      type: "checkout.session.completed",
      data: {
        object: {
          id: awaitingRow.stripeCheckoutSessionId,
          object: "checkout.session",
          status: "complete",
          payment_intent: "pi_1",
          metadata: { orderId: awaitingRow.id },
        },
      },
    };
    // A hold for less than the order total never reaches staff.
    amountCapturable = 1199;
    await connectWebhook({ db, env, request: await signConnectEvent(completedEvent) });
    const underpaid = await db.select().from(orders).where(eq(orders.id, awaitingRow.id)).get();
    expect(underpaid?.status).toBe("awaiting_payment");

    amountCapturable = 1200;
    const validRes = await connectWebhook({ db, env, request: await signConnectEvent(completedEvent) });
    expect(validRes.status).toBe(200);

    const authorizedRow = await db.select().from(orders).where(eq(orders.id, awaitingRow.id)).get();
    expect(authorizedRow?.status).toBe("received");
    expect(authorizedRow?.number).toBe(1);
    expect(authorizedRow?.stripePaymentIntentId).toBe("pi_1");

    // 4. Staff accepts -> captures PaymentIntent and sets paidAt.
    await staff.admin.ordering.accept({ branchId: tenant.branchId, id: awaitingRow.id });
    const capturedRow = await db.select().from(orders).where(eq(orders.id, awaitingRow.id)).get();
    expect(capturedRow?.status).toBe("accepted");
    expect(capturedRow?.paidAt).not.toBeNull();
    expect(stripeCalls.some((c) => c.path === "/v1/payment_intents/pi_1/capture")).toBe(true);

    // 5. Staff cancels accepted online order -> creates Stripe refund (with application fee refund) and sets refundedAt.
    await staff.admin.ordering.cancel({ branchId: tenant.branchId, id: awaitingRow.id });
    const refundedRow = await db.select().from(orders).where(eq(orders.id, awaitingRow.id)).get();
    expect(refundedRow?.status).toBe("cancelled");
    expect(refundedRow?.refundedAt).not.toBeNull();
    expect(stripeCalls.some((c) => c.path === "/v1/refunds" && c.body.includes("refund_application_fee=true"))).toBe(
      true,
    );

    // 6. Second order: if Stripe hold was already canceled before accept, accept converts order to cancelled + PRECONDITION_FAILED.
    await guest.ordering.place({
      host: tenant.host,
      lines: [{ dishId, optionIds: [], extraIds: [], quantity: 1 }],
      pickup: { kind: "asap" },
      contact: { name: "Pablo", phone: "600333444", email: "pablo@test.local" },
      fulfillment: "pickup",
      payment: { option: "online" },
      expectedTotal: 1200,
      locale: "es",
    });
    const order2 = await db.select().from(orders).where(eq(orders.contactEmail, "pablo@test.local")).get();
    if (!order2) throw new Error("Expected second online order");
    currentOrderId = order2.id;

    const validReq2 = await signConnectEvent({
      id: "evt_ok_acct_2",
      object: "event",
      account: stripeAccountId,
      type: "checkout.session.completed",
      data: {
        object: {
          id: order2.stripeCheckoutSessionId,
          object: "checkout.session",
          status: "complete",
          payment_intent: "pi_2",
          metadata: { orderId: order2.id },
        },
      },
    });
    await connectWebhook({ db, env, request: validReq2 });

    captureShouldFailAsCanceled = true;
    await expectTrpcError({
      promise: staff.admin.ordering.accept({ branchId: tenant.branchId, id: order2.id }),
      code: "PRECONDITION_FAILED",
      message: "PAYMENT_EXPIRED",
    });
    const lostHoldRow = await db.select().from(orders).where(eq(orders.id, order2.id)).get();
    expect(lostHoldRow?.status).toBe("cancelled");
    expect(lostHoldRow?.paidAt).toBeNull();

    // Every call ran on the restaurant's connected account, never on the platform's.
    expect(stripeCalls.filter((c) => c.account !== stripeAccountId)).toEqual([]);
  });

  test("a guest holds at most three open orders, and an action in progress blocks any other", async () => {
    const api = createApiHarness();
    harness = api;
    const { db } = api;
    const { tenant, dishId } = await seedOrderingBranch({ harness: api, id: "ord_limits" });
    const staff = api.caller({ session: tenant.owner.session });
    const placeFor = (email: string) => placeInPerson({ harness: api, tenant, dishId, email });

    const first = await placeFor("busy@test.local");
    await placeFor("busy@test.local");
    await placeFor("busy@test.local");
    await expectTrpcError({ promise: placeFor("busy@test.local"), code: "TOO_MANY_REQUESTS" });
    await placeFor("other@test.local");
    expect(await db.select().from(orders).where(eq(orders.contactEmail, "busy@test.local")).all()).toHaveLength(3);

    // Another worker already claimed this order to reject it.
    await db.update(orders).set({ pendingAction: "reject" }).where(eq(orders.id, first.id));
    await expectTrpcError({
      promise: staff.admin.ordering.accept({ branchId: tenant.branchId, id: first.id }),
      code: "CONFLICT",
    });
    const claimed = await db.select().from(orders).where(eq(orders.id, first.id)).get();
    expect(claimed?.status).toBe("received");
    expect(claimed?.pendingAction).toBe("reject");
  });

  test.each(["ORDER_LIMITER", "ORDER_EMAIL_LIMITER"] as const)(
    "%s stops an order before it is stored",
    async (limiter) => {
      harness = createApiHarness({
        envOverrides: { [limiter]: { limit: () => Promise.resolve({ success: false }) } },
      });
      const { tenant, dishId } = await seedOrderingBranch({ harness, id: "ord_throttled" });

      await expectTrpcError({
        promise: placeInPerson({ harness, tenant, dishId, email: "fast@test.local" }),
        code: "TOO_MANY_REQUESTS",
      });
      expect(await harness.db.select().from(orders).all()).toEqual([]);
    },
  );

  test("two consecutive expired orders auto-pause the branch, while accepting resets the counter", async () => {
    harness = createApiHarness();
    const { db, env } = harness;
    const { tenant, dishId } = await seedOrderingBranch({ harness, id: "ord_expiry" });

    const staff = harness.caller({ session: tenant.owner.session });
    const guest = harness.caller();

    // 1st expired order -> status expired, consecutiveExpired = 1, NOT paused yet.
    const o1 = await placeInPerson({ harness, tenant, dishId, email: "exp1@test.local" });
    await db
      .update(orders)
      .set({ expiresAt: Date.now() - 1000 })
      .where(eq(orders.id, o1.id));

    // Staff cannot accept an already-expired order.
    await expectTrpcError({
      promise: staff.admin.ordering.accept({ branchId: tenant.branchId, id: o1.id }),
      code: "CONFLICT",
    });

    await expireDue({ db, env }, tenant.branchId);
    const o1AfterExpire = await db.select().from(orders).where(eq(orders.id, o1.id)).get();
    expect(o1AfterExpire?.status).toBe("expired");
    let cfg = await db
      .select()
      .from(branchOrderingSettings)
      .where(eq(branchOrderingSettings.branchId, tenant.branchId))
      .get();
    expect(cfg?.consecutiveExpired).toBe(1);
    expect(cfg?.pausedAt).toBeNull();

    // Accepting the next order resets consecutiveExpired back to 0.
    const o2 = await placeInPerson({ harness, tenant, dishId, email: "ok@test.local" });
    await staff.admin.ordering.accept({ branchId: tenant.branchId, id: o2.id });
    cfg = await db
      .select()
      .from(branchOrderingSettings)
      .where(eq(branchOrderingSettings.branchId, tenant.branchId))
      .get();
    expect(cfg?.consecutiveExpired).toBe(0);

    // Two consecutive expiries now auto-pause the branch and block new guest orders.
    const o3 = await placeInPerson({ harness, tenant, dishId, email: "exp3@test.local" });
    const o4 = await placeInPerson({ harness, tenant, dishId, email: "exp4@test.local" });
    await db
      .update(orders)
      .set({ expiresAt: Date.now() - 2000 })
      .where(eq(orders.id, o3.id));
    await db
      .update(orders)
      .set({ expiresAt: Date.now() - 1000 })
      .where(eq(orders.id, o4.id));

    await expireDue({ db, env }, tenant.branchId);

    cfg = await db
      .select()
      .from(branchOrderingSettings)
      .where(eq(branchOrderingSettings.branchId, tenant.branchId))
      .get();
    expect(cfg?.consecutiveExpired).toBe(2);
    expect(cfg?.pausedAt).not.toBeNull();
    expect(cfg?.pausedBy).toBe("auto");

    await expectTrpcError({
      promise: guest.ordering.place({
        host: tenant.host,
        lines: [{ dishId, optionIds: [], extraIds: [], quantity: 1 }],
        pickup: { kind: "asap" },
        contact: { name: "Blocked", phone: "611222334", email: "blocked@test.local" },
        fulfillment: "pickup",
        payment: { option: "in_person" },
        expectedTotal: 1200,
        locale: "es",
      }),
      code: "BAD_REQUEST",
      message: "CLOSED",
    });
  });
});
