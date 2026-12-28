import { branches } from "@qmenut/db/schema/branches";
import { branchSubscriptions } from "@qmenut/db/schema/restaurants";
import { buildDefaultTenantThemeConfig } from "@qmenut/ui/theme/tenant-theme-config";
import { afterEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import Stripe from "stripe";

import { handleStripeWebhook } from "./handle-stripe-webhook";
import { runManualSubscriptionJobs } from "./manual-subscription-jobs";
import { mapStripeStatus } from "./map-stripe-status";
import { syncSubscriptionState } from "./sync-subscription-state";
import { entitledPlanCode } from "../../lib/billing/entitlement";
import { putTheme } from "../../lib/theme/tenant-theme-store";
import {
  asTestDouble,
  createApiHarness,
  expectTrpcError,
  extractRequestUrl,
  seedTenant,
} from "../../test-helpers/api-test-harness";

import type { ApiTestHarness } from "../../test-helpers/api-test-harness";

const DAY_MS = 86_400_000;

function makeStripeSubscription({
  id = "sub_stripe_123",
  status = "active",
  priceId = "price_test_business",
  restaurantId,
  branchId,
  cancelAtPeriodEnd = false,
  currentPeriodEnd = Math.floor(Date.now() / 1000) + 30 * 86_400,
  founder,
}: {
  id?: string;
  status?: Stripe.Subscription.Status;
  priceId?: string;
  restaurantId?: string;
  branchId?: string;
  cancelAtPeriodEnd?: boolean;
  currentPeriodEnd?: number;
  founder?: boolean;
}): Stripe.Subscription {
  const metadata: Record<string, string> = {};
  if (restaurantId) metadata.restaurantId = restaurantId;
  if (branchId) metadata.branchId = branchId;
  if (founder !== undefined) metadata.founder = String(founder);

  return asTestDouble<Stripe.Subscription>({
    id,
    object: "subscription",
    status,
    cancel_at_period_end: cancelAtPeriodEnd,
    metadata,
    items: {
      object: "list",
      data: [
        {
          id: "si_test_1",
          object: "subscription_item",
          current_period_end: currentPeriodEnd,
          price: { id: priceId, object: "price" },
        },
      ],
    },
  });
}

async function signedWebhookRequest({
  event,
  secret,
  signatureOverride,
}: {
  event: Record<string, unknown>;
  secret: string;
  signatureOverride?: string | null;
}): Promise<Request> {
  const payload = JSON.stringify(event);
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (signatureOverride === undefined) {
    headers["stripe-signature"] = await Stripe.webhooks.generateTestHeaderStringAsync({
      payload,
      secret,
      cryptoProvider: Stripe.createSubtleCryptoProvider(),
    });
  } else if (signatureOverride !== null) {
    headers["stripe-signature"] = signatureOverride;
  }
  return new Request("https://api.qmenut.app/webhooks/stripe", { method: "POST", headers, body: payload });
}

describe("billing and Stripe subscription sync", () => {
  let harness: ApiTestHarness | null = null;
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    harness?.close();
    harness = null;
  });

  test("mapStripeStatus and entitledPlanCode follow billing policy", () => {
    expect(mapStripeStatus("trialing")).toBe("trialing");
    expect(mapStripeStatus("active")).toBe("active");
    expect(mapStripeStatus("past_due")).toBe("past_due");
    expect(mapStripeStatus("unpaid")).toBe("past_due");
    expect(mapStripeStatus("incomplete")).toBe("past_due");
    expect(mapStripeStatus("canceled")).toBe("canceled");
    expect(mapStripeStatus("incomplete_expired")).toBe("canceled");
    expect(mapStripeStatus("paused")).toBe("canceled");

    expect(entitledPlanCode("trialing", "business")).toBe("business");
    expect(entitledPlanCode("active", "business")).toBe("business");
    expect(entitledPlanCode("past_due", "business")).toBe("business");
    expect(entitledPlanCode("canceled", "business")).toBe("basic");
  });

  test("webhook rejects missing or forged signatures without touching the database", async () => {
    harness = createApiHarness();
    const { db, env } = harness;
    const tenant = await seedTenant({ db, id: "sig", planCode: "basic" });

    const missingSig = await signedWebhookRequest({
      event: { id: "evt_1", type: "customer.subscription.deleted", data: { object: {} } },
      secret: env.STRIPE_WEBHOOK_SECRET,
      signatureOverride: null,
    });
    const missingRes = await handleStripeWebhook({ request: missingSig, env, db });
    expect(missingRes.status).toBe(400);

    const forgedSig = await signedWebhookRequest({
      event: { id: "evt_2", type: "customer.subscription.deleted", data: { object: {} } },
      secret: "whsec_wrong_secret",
    });
    const forgedRes = await handleStripeWebhook({ request: forgedSig, env, db });
    expect(forgedRes.status).toBe(400);

    const branch = await db.select().from(branches).where(eq(branches.id, tenant.branchId)).get();
    expect(branch?.planCode).toBe("basic");
  });

  test("checkout, past_due, cancellation, and re-upgrade keep branch plan, KV theme, cache, and features in sync", async () => {
    harness = createApiHarness();
    const { db, env, themeKv } = harness;
    const tenant = await seedTenant({ db, id: "stripeflow", planCode: "basic", isActive: false });

    // Tenant previously configured a custom theme while on Basic.
    await putTheme({
      env,
      host: tenant.host,
      config: { ...buildDefaultTenantThemeConfig("bistro"), primary: "#123456", plan: "basic" },
    });

    const periodEndSec = Math.floor(Date.now() / 1000) + 30 * 86_400;
    let authoritativeSub = makeStripeSubscription({
      id: "sub_live_1",
      status: "active",
      restaurantId: tenant.restaurantId,
      branchId: tenant.branchId,
      currentPeriodEnd: periodEndSec,
      founder: true,
    });

    globalThis.fetch = (async (input) => {
      const url = extractRequestUrl(input);
      if (url.includes(`/v1/subscriptions/${authoritativeSub.id}`)) {
        return Response.json(authoritativeSub);
      }
      throw new Error(`Unexpected fetch to ${url}`);
    }) as typeof fetch;

    // 1. checkout.session.completed upgrades inactive Basic branch -> active Business and clears KV basic flag.
    const checkoutReq = await signedWebhookRequest({
      secret: env.STRIPE_WEBHOOK_SECRET,
      event: {
        id: "evt_checkout",
        object: "event",
        type: "checkout.session.completed",
        data: { object: { id: "cs_1", object: "checkout.session", subscription: authoritativeSub.id } },
      },
    });
    const checkoutRes = await handleStripeWebhook({ request: checkoutReq, env, db });
    expect(checkoutRes.status).toBe(200);

    const upgradedBranch = await db.select().from(branches).where(eq(branches.id, tenant.branchId)).get();
    const upgradedSub = await db
      .select()
      .from(branchSubscriptions)
      .where(eq(branchSubscriptions.branchId, tenant.branchId))
      .get();
    expect(upgradedBranch?.planCode).toBe("business");
    expect(upgradedBranch?.isActive).toBe(true);
    expect(upgradedSub?.status).toBe("active");
    expect(upgradedSub?.stripeSubscriptionId).toBe("sub_live_1");
    expect(upgradedSub?.founder).toBe(true);
    expect(upgradedSub?.currentPeriodEnd).toBe(periodEndSec * 1000);

    const themeAfterUpgrade = JSON.parse(themeKv.get(tenant.host) ?? "{}") as { template?: string; plan?: string };
    expect(themeAfterUpgrade.template).toBe("bistro");
    expect(themeAfterUpgrade.plan).toBeUndefined();
    expect(themeKv.has(`menuVersion:${tenant.host}`)).toBe(true);

    // Business feature is now unlocked on tRPC.
    const ownerCaller = harness.caller({ session: tenant.owner.session });
    const loyaltyBefore = await ownerCaller.admin.loyalty.getProgram();
    expect(loyaltyBefore.rewards).toEqual([]);

    // 2. Out-of-order customer.subscription.updated (payload says trialing, Stripe API says past_due).
    // Handler re-fetches from Stripe, so past_due wins and Business stays active during grace period.
    authoritativeSub = makeStripeSubscription({
      id: "sub_live_1",
      status: "past_due",
      restaurantId: tenant.restaurantId,
      branchId: tenant.branchId,
      cancelAtPeriodEnd: true,
      currentPeriodEnd: periodEndSec,
      founder: true,
    });
    const outOfOrderReq = await signedWebhookRequest({
      secret: env.STRIPE_WEBHOOK_SECRET,
      event: {
        id: "evt_updated",
        object: "event",
        type: "customer.subscription.updated",
        data: {
          object: makeStripeSubscription({
            id: "sub_live_1",
            status: "trialing",
            restaurantId: tenant.restaurantId,
            branchId: tenant.branchId,
          }),
        },
      },
    });
    const outOfOrderRes = await handleStripeWebhook({ request: outOfOrderReq, env, db });
    expect(outOfOrderRes.status).toBe(200);

    const pastDueSub = await db
      .select()
      .from(branchSubscriptions)
      .where(eq(branchSubscriptions.branchId, tenant.branchId))
      .get();
    const pastDueBranch = await db.select().from(branches).where(eq(branches.id, tenant.branchId)).get();
    expect(pastDueSub?.status).toBe("past_due");
    expect(pastDueSub?.cancelAtPeriodEnd).toBe(true);
    expect(pastDueBranch?.planCode).toBe("business");

    // 3. invoice.payment_failed (parent.subscription_details shape) converges via Stripe retrieve.
    authoritativeSub = makeStripeSubscription({
      id: "sub_live_1",
      status: "past_due",
      restaurantId: tenant.restaurantId,
      branchId: tenant.branchId,
      cancelAtPeriodEnd: false,
      currentPeriodEnd: periodEndSec,
      founder: true,
    });
    const invoiceFailedReq = await signedWebhookRequest({
      secret: env.STRIPE_WEBHOOK_SECRET,
      event: {
        id: "evt_invoice_failed",
        object: "event",
        type: "invoice.payment_failed",
        data: {
          object: {
            id: "in_1",
            object: "invoice",
            parent: { subscription_details: { subscription: "sub_live_1" } },
          },
        },
      },
    });
    const invoiceRes = await handleStripeWebhook({ request: invoiceFailedReq, env, db });
    expect(invoiceRes.status).toBe(200);
    const afterInvoice = await db
      .select()
      .from(branchSubscriptions)
      .where(eq(branchSubscriptions.branchId, tenant.branchId))
      .get();
    expect(afterInvoice?.cancelAtPeriodEnd).toBe(false);

    // 4. customer.subscription.deleted downgrades to Basic, preserves custom theme with plan:"basic", keeps menu online.
    const deletedReq = await signedWebhookRequest({
      secret: env.STRIPE_WEBHOOK_SECRET,
      event: {
        id: "evt_deleted",
        object: "event",
        type: "customer.subscription.deleted",
        data: {
          object: makeStripeSubscription({
            id: "sub_live_1",
            status: "canceled",
            restaurantId: tenant.restaurantId,
            branchId: tenant.branchId,
          }),
        },
      },
    });
    const deletedRes = await handleStripeWebhook({ request: deletedReq, env, db });
    expect(deletedRes.status).toBe(200);

    const downgradedBranch = await db.select().from(branches).where(eq(branches.id, tenant.branchId)).get();
    const canceledSub = await db
      .select()
      .from(branchSubscriptions)
      .where(eq(branchSubscriptions.branchId, tenant.branchId))
      .get();
    expect(downgradedBranch?.planCode).toBe("basic");
    expect(downgradedBranch?.isActive).toBe(true);
    expect(canceledSub?.status).toBe("canceled");

    const themeAfterCancel = JSON.parse(themeKv.get(tenant.host) ?? "{}") as { template?: string; plan?: string };
    expect(themeAfterCancel.template).toBe("bistro");
    expect(themeAfterCancel.plan).toBe("basic");

    // Business feature is immediately revoked via tRPC once downgraded to Basic.
    await expectTrpcError({ promise: ownerCaller.admin.loyalty.getProgram(), code: "FORBIDDEN" });

    // 5. Paying again with a new subscription restores Business and the stored custom theme.
    authoritativeSub = makeStripeSubscription({
      id: "sub_live_2",
      restaurantId: tenant.restaurantId,
      branchId: tenant.branchId,
    });
    const reupgradeReq = await signedWebhookRequest({
      secret: env.STRIPE_WEBHOOK_SECRET,
      event: {
        id: "evt_reupgrade",
        object: "event",
        type: "checkout.session.completed",
        data: { object: { id: "cs_2", object: "checkout.session", subscription: authoritativeSub.id } },
      },
    });
    await handleStripeWebhook({ request: reupgradeReq, env, db });

    const restoredBranch = await db.select().from(branches).where(eq(branches.id, tenant.branchId)).get();
    expect(restoredBranch?.planCode).toBe("business");
    const restoredTheme = JSON.parse(themeKv.get(tenant.host) ?? "{}") as { primary?: string; plan?: string };
    expect(restoredTheme.primary).toBe("#123456");
    expect(restoredTheme.plan).toBeUndefined();
    const loyaltyRestored = await ownerCaller.admin.loyalty.getProgram();
    expect(loyaltyRestored.rewards).toEqual([]);
  });

  test("syncSubscriptionState ignores unknown price IDs and missing tenant metadata", async () => {
    harness = createApiHarness();
    const { db, env } = harness;
    const tenant = await seedTenant({ db, id: "ignore", planCode: "basic" });

    await syncSubscriptionState({
      db,
      env,
      subscription: makeStripeSubscription({
        priceId: "price_unrelated_product",
        restaurantId: tenant.restaurantId,
        branchId: tenant.branchId,
      }),
    });
    await syncSubscriptionState({
      db,
      env,
      subscription: makeStripeSubscription({ priceId: env.STRIPE_PRICE_BUSINESS }),
    });

    const branch = await db.select().from(branches).where(eq(branches.id, tenant.branchId)).get();
    const subs = await db.select().from(branchSubscriptions).all();
    expect(branch?.planCode).toBe("basic");
    expect(subs).toHaveLength(0);
  });

  test("manual subscription cron expires single-branch online, multi-branch offline, reminds at 5d, and skips Stripe subs", async () => {
    harness = createApiHarness();
    const { db, env, sentEmails, themeKv } = harness;
    const now = Date.now();

    // 1. Single-branch expired trial -> falls back to Basic, stays online (isActive: true), sends trial-ended.
    const single = await seedTenant({
      db,
      id: "single_exp",
      planCode: "business",
      subscription: {
        planCode: "business",
        status: "trialing",
        stripeSubscriptionId: null,
        currentPeriodEnd: now - 60_000,
      },
    });

    // 2. Multi-branch expired manual plan -> falls back to Basic, goes dark (isActive: false), sends plan-ended.
    const multi = await seedTenant({
      db,
      id: "multi_exp",
      planCode: "business",
      subscription: {
        planCode: "business",
        status: "active",
        stripeSubscriptionId: null,
        currentPeriodEnd: now - 60_000,
      },
    });
    await db.insert(branches).values({
      id: "branch_multi_exp_2",
      restaurantId: multi.restaurantId,
      name: "Second branch",
      customDomain: "multi-exp-2.qmenut.test",
      planCode: "business",
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });

    // 3. Manual trial ending in 4.5 days -> sends trial-ending reminder, stays Business.
    const reminding = await seedTenant({
      db,
      id: "reminding",
      planCode: "business",
      subscription: {
        planCode: "business",
        status: "trialing",
        stripeSubscriptionId: null,
        currentPeriodEnd: now + 4.5 * DAY_MS,
      },
    });

    // 4. Stripe-backed subscription with past currentPeriodEnd -> must NOT be touched by manual cron.
    const stripeManaged = await seedTenant({
      db,
      id: "stripe_keep",
      planCode: "business",
      subscription: {
        planCode: "business",
        status: "active",
        stripeSubscriptionId: "sub_real_stripe_999",
        currentPeriodEnd: now - 60_000,
      },
    });

    await runManualSubscriptionJobs(env);

    const singleBranch = await db.select().from(branches).where(eq(branches.id, single.branchId)).get();
    const singleSub = await db
      .select()
      .from(branchSubscriptions)
      .where(eq(branchSubscriptions.branchId, single.branchId))
      .get();
    expect(singleBranch?.planCode).toBe("basic");
    expect(singleBranch?.isActive).toBe(true);
    expect(singleSub?.status).toBe("canceled");
    expect(singleSub?.expiryNotice).toBeNull();
    expect(themeKv.has(`menuVersion:${single.host}`)).toBe(true);

    const multiBranch = await db.select().from(branches).where(eq(branches.id, multi.branchId)).get();
    const multiSub = await db
      .select()
      .from(branchSubscriptions)
      .where(eq(branchSubscriptions.branchId, multi.branchId))
      .get();
    expect(multiBranch?.planCode).toBe("basic");
    expect(multiBranch?.isActive).toBe(false);
    expect(multiSub?.status).toBe("canceled");
    expect(multiSub?.expiryNotice).toBeNull();

    const remindingBranch = await db.select().from(branches).where(eq(branches.id, reminding.branchId)).get();
    expect(remindingBranch?.planCode).toBe("business");

    const stripeBranch = await db.select().from(branches).where(eq(branches.id, stripeManaged.branchId)).get();
    const stripeSub = await db
      .select()
      .from(branchSubscriptions)
      .where(eq(branchSubscriptions.branchId, stripeManaged.branchId))
      .get();
    expect(stripeBranch?.planCode).toBe("business");
    expect(stripeSub?.status).toBe("active");

    const reminderMail = sentEmails.find((e) => e.to === reminding.owner.email);
    const singleMail = sentEmails.find((e) => e.to === single.owner.email);
    const multiMail = sentEmails.find((e) => e.to === multi.owner.email);

    expect(reminderMail?.template).toBe("trial-notice");
    expect(reminderMail?.data.kind).toBe("trial-ending");
    expect(reminderMail?.data.menuOnline).toBe(true);

    expect(singleMail?.template).toBe("trial-notice");
    expect(singleMail?.data.kind).toBe("trial-ended");
    expect(singleMail?.data.menuOnline).toBe(true);

    expect(multiMail?.template).toBe("trial-notice");
    expect(multiMail?.data.kind).toBe("plan-ended");
    expect(multiMail?.data.menuOnline).toBe(false);

    expect(sentEmails.some((e) => e.to === stripeManaged.owner.email)).toBe(false);
  });
});
