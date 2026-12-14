import { getLocalDayAndMinute } from "@qmenut/db/domain/local-time";
import { clubMemberships, clubPlans, clubRedemptions } from "@qmenut/db/schema/club";
import { restaurants, restaurantStripeAccounts as accounts } from "@qmenut/db/schema/restaurants";
import * as Sentry from "@sentry/cloudflare";
import { TRPCError } from "@trpc/server";
import { and, eq, isNull, ne, notInArray, sql } from "drizzle-orm";

import { signLoyaltyToken } from "../../lib/loyalty/token";
import { StripeProvider } from "../../lib/stripe/stripe-provider";

import type { RuntimeEnv } from "../../config/env/schema";
import type { DrizzleDb } from "@qmenut/db/client";
import type Stripe from "stripe";

export interface ClubContext {
  db: DrizzleDb;
  env: RuntimeEnv;
}
export type Plan = typeof clubPlans.$inferSelect;
export type Membership = typeof clubMemberships.$inferSelect;

const provider = StripeProvider.getInstance();
export const stripeOf = (env: RuntimeEnv) => provider.getClient(env);
/** Statuses that still hold the email's one membership: anything Stripe may still charge or recover. */
export const ended = ["canceled", "incomplete_expired"];

/**
 * The restaurant's club. `account` is the connected account members pay on (kept for existing members even when the
 * club is off); `open` says whether new guests may join.
 */
export async function clubOf({ db }: ClubContext, restaurantId: string) {
  const row = await db
    .select({ restaurant: restaurants, account: accounts })
    .from(restaurants)
    .leftJoin(accounts, eq(accounts.restaurantId, restaurants.id))
    .where(eq(restaurants.id, restaurantId))
    .get();
  if (!row) throw new TRPCError({ code: "NOT_FOUND" });
  // No webhook-secret check: `claim` records joins and the pass re-reads stale periods, so webhooks only speed things up.
  const connected = row.restaurant.countryCode === "ESP" && row.account?.status === "connected";
  return {
    restaurant: row.restaurant,
    connected,
    open: row.restaurant.clubEnabled && connected,
    account: row.account?.stripeAccountId ?? null,
  };
}

/** Shown on the menu: switched on, Stripe connected, and something to join. */
export async function clubOffered(db: DrizzleDb, restaurantId: string) {
  const row = await db
    .select({ id: clubPlans.id })
    .from(clubPlans)
    .innerJoin(restaurants, eq(restaurants.id, clubPlans.restaurantId))
    .innerJoin(accounts, eq(accounts.restaurantId, clubPlans.restaurantId))
    .where(
      and(
        eq(clubPlans.restaurantId, restaurantId),
        isNull(clubPlans.archivedAt),
        eq(restaurants.clubEnabled, true),
        eq(restaurants.countryCode, "ESP"),
        eq(accounts.status, "connected"),
      ),
    )
    .get();
  return Boolean(row);
}

function subscriptionFields(subscription: Stripe.Subscription) {
  const item = subscription.items.data[0];
  return {
    status: subscription.status,
    cancelAtPeriodEnd: subscription.cancel_at_period_end,
    currentPeriodStart: (item?.current_period_start ?? subscription.start_date) * 1000,
    currentPeriodEnd: (item?.current_period_end ?? subscription.start_date) * 1000,
    updatedAt: Date.now(),
  };
}

export async function syncSubscription({ db }: ClubContext, subscription: Stripe.Subscription) {
  return db
    .update(clubMemberships)
    .set(subscriptionFields(subscription))
    .where(eq(clubMemberships.stripeSubscriptionId, subscription.id))
    .returning()
    .get();
}

export function passToken(env: RuntimeEnv, membership: Membership) {
  return signLoyaltyToken({
    secret: env.LOYALTY_TOKEN_SECRET,
    payload: { v: 1, t: "pass", mid: membership.id, rid: membership.restaurantId, tv: membership.tokenVersion },
  });
}

export function passPath(locale: string) {
  return `/${locale}/club/pase`;
}

export async function emailPass(
  { env }: ClubContext,
  input: { membership: Membership; host: string; locale: string; restaurantName: string; planName: string },
) {
  const { membership, host, locale, restaurantName, planName } = input;
  try {
    const token = await passToken(env, membership);
    const response = await env.EMAIL_WORKER.fetch("https://email-worker.internal/send?productId=qmenut", {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        template: "club-pass",
        to: membership.email,
        fromProfile: "qmenut-default",
        data: { locale, restaurantName, planName, passUrl: `https://${host}${passPath(locale)}#t=${token}` },
        metadata: { requestId: crypto.randomUUID(), source: "club" },
      }),
    });
    if (!response.ok) Sentry.captureMessage(`Email worker rejected club-pass: ${response.status}`);
  } catch (error) {
    Sentry.captureException(error, { tags: { module: "club" } });
  }
}

/**
 * Records the membership a completed Checkout paid for. `claim` (guest back from Stripe) and the webhook both call
 * it; whichever inserts first emails the pass.
 */
export async function join(
  ctx: ClubContext,
  { session, account }: { session: Stripe.Checkout.Session; account: string },
) {
  const { db, env } = ctx;
  const { planId, host, locale } = session.metadata ?? {};
  const subscriptionId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
  const email = (session.customer_details?.email ?? session.customer_email)?.toLowerCase();
  if (session.status !== "complete" || !planId || !host || !locale || !subscriptionId || !email) return null;
  const found = await db
    .select({ plan: clubPlans, restaurant: restaurants, account: accounts.stripeAccountId })
    .from(clubPlans)
    .innerJoin(restaurants, eq(restaurants.id, clubPlans.restaurantId))
    .innerJoin(accounts, eq(accounts.restaurantId, clubPlans.restaurantId))
    .where(eq(clubPlans.id, planId))
    .get();
  if (found?.account !== account) {
    console.error("Club session on an unexpected account", session.id);
    return null;
  }
  const subscription = await stripeOf(env).subscriptions.retrieve(subscriptionId, {}, { stripeAccount: account });
  const now = Date.now();
  const inserted = await db
    .insert(clubMemberships)
    .values({
      id: crypto.randomUUID(),
      restaurantId: found.restaurant.id,
      planId,
      email,
      stripeSubscriptionId: subscription.id,
      ...subscriptionFields(subscription),
      createdAt: now,
    })
    .onConflictDoNothing({ target: clubMemberships.stripeSubscriptionId })
    .returning()
    .get();
  if (!inserted) {
    return db.select().from(clubMemberships).where(eq(clubMemberships.stripeSubscriptionId, subscription.id)).get();
  }
  // ponytail: two tabs paying at once make two memberships; flagged here and refunded by the owner from Stripe.
  const twin = await db
    .select({ id: clubMemberships.id })
    .from(clubMemberships)
    .where(
      and(
        eq(clubMemberships.restaurantId, found.restaurant.id),
        eq(clubMemberships.email, email),
        ne(clubMemberships.id, inserted.id),
        notInArray(clubMemberships.status, ended),
      ),
    )
    .get();
  if (twin) Sentry.captureMessage(`Duplicate club membership ${inserted.id} for ${found.restaurant.id}`);
  await emailPass(ctx, {
    membership: inserted,
    host,
    locale,
    restaurantName: found.restaurant.name,
    planName: found.plan.name,
  });
  return inserted;
}

/** A missed renewal webhook heals on the next pass view: once the period is over, ask Stripe. */
export async function refresh(ctx: ClubContext, { membership, account }: { membership: Membership; account: string }) {
  if (membership.currentPeriodEnd > Date.now() || ended.includes(membership.status)) return membership;
  try {
    const subscription = await stripeOf(ctx.env).subscriptions.retrieve(
      membership.stripeSubscriptionId,
      {},
      { stripeAccount: account },
    );
    return (await syncSubscription(ctx, subscription)) ?? membership;
  } catch (error) {
    Sentry.captureException(error, { tags: { module: "club" } });
    return membership;
  }
}

export function localDay(timeZone: string, nowMs = Date.now()) {
  return getLocalDayAndMinute({ timeZone, nowMs }).date;
}

/** Redemptions that count against the current window: today's (local) for `day`, this billing period's for `month`. */
function inWindow({ membership, plan, day }: { membership: Membership; plan: Plan; day: string }) {
  return sql`membership_id = ${membership.id} AND undone_at IS NULL AND ${
    plan.window === "day" ? sql`local_day = ${day}` : sql`created_at >= ${membership.currentPeriodStart}`
  }`;
}

export async function usedInWindow(db: DrizzleDb, input: { membership: Membership; plan: Plan; day: string }) {
  const row = await db
    .select({ n: sql<number>`count(*)` })
    .from(clubRedemptions)
    .where(inWindow(input))
    .get();
  return row?.n ?? 0;
}

/** Race-safe like stamp requests: the count and the insert are one statement. Returns false when the window is full. */
export async function insertRedemption(
  db: DrizzleDb,
  input: { membership: Membership; plan: Plan; day: string; branchId: string; now: number },
) {
  const { membership, plan, day, branchId, now } = input;
  const result = await db.run(sql`
    INSERT INTO club_redemptions (id, membership_id, restaurant_id, branch_id, local_day, created_at)
    SELECT ${crypto.randomUUID()}, ${membership.id}, ${membership.restaurantId}, ${branchId}, ${day}, ${now}
    WHERE (SELECT count(*) FROM club_redemptions WHERE ${inWindow(input)}) < ${plan.quantity}
  `);
  return result.meta.changes === 1;
}
