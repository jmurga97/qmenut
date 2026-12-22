import { listBranches } from "@qmenut/db/repositories/admin-branches.repository";
import { dishBelongsToRestaurant } from "@qmenut/db/repositories/loyalty-admin.repository";
import { clubMemberships, clubPlans, clubRedemptions, clubWindows } from "@qmenut/db/schema/club";
import { restaurants } from "@qmenut/db/schema/restaurants";
import { TRPCError } from "@trpc/server";
import { and, count, desc, eq, isNull, notInArray, sql } from "drizzle-orm";
import { z } from "zod";

import {
  clubOf,
  emailPass,
  ended,
  insertRedemption,
  join,
  localDay,
  passPath,
  passToken,
  refresh,
  stripeOf,
  syncSubscription,
  usedInWindow,
} from "./club";
import { verifyLoyaltyToken } from "../../lib/loyalty/token";
import { verifyVenueCode } from "../../lib/loyalty/venue-code";
import { bumpPublicContentVersionForRestaurant } from "../../lib/public-content-version";
import { labProcedure, publicProcedure, router, tenantProcedure } from "../../trpc/trpc";
import { assertBranchAccess } from "../admin-tenant/assert-branch-access";
import { requirePermission } from "../admin-tenant/require-permission";
import { maskEmail } from "../loyalty/mask-email";
import { tokenHash } from "../ordering/messages";
import { locales } from "../ordering/stripe-checkout";
import { resolveTenantFromRequest } from "../tenant/resolve-tenant";

import type { ClubContext, Membership, Plan } from "./club";
import type { Permission } from "@qmenut/permissions";

const id = z.string().min(1).max(128);
const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
const locale = z.string().trim().toLowerCase().max(20);
const CLAIM_WINDOW_MS = 60 * 60 * 1000;
const checkoutInput = z.object({ planId: id, email, locale, termsAccepted: z.literal(true) });
const claimInput = z.object({ sessionId: z.string().regex(/^cs_\w+$/) });
const redeemInput = z.object({ venueCode: z.string().regex(/^\d{4}$/) });
const cancelInput = z.object({ cancel: z.boolean() });
const resendInput = z.object({ email, locale });

/** The guest's live membership at the restaurant: the one they may hold. */
function liveMembership(restaurantId: string, guestEmail: string) {
  return and(
    eq(clubMemberships.restaurantId, restaurantId),
    eq(clubMemberships.email, guestEmail),
    notInArray(clubMemberships.status, ended),
  );
}
async function limited(limiter: RateLimit, key: string) {
  const result = await limiter.limit({ key });
  return !result.success;
}

function fail(code: "NOT_FOUND" | "CONFLICT" | "PRECONDITION_FAILED" | "TOO_MANY_REQUESTS", message?: string): never {
  throw new TRPCError({ code, message });
}
function ip(request: Request) {
  return request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0] ?? "unknown";
}

const guest = publicProcedure
  .input(z.object({ host: z.string().min(1).max(256) }))
  .use(async ({ ctx, input, next }) => {
    const tenant = await resolveTenantFromRequest({ ...ctx, host: input.host });
    if (!tenant) fail("NOT_FOUND");
    const club = await clubOf(ctx, tenant.restaurantId);
    return next({ ctx: { ...ctx, tenant, club } });
  });

/** The member behind a pass token: same restaurant, current token version, synced with Stripe when stale. */
const member = guest.input(z.object({ token: z.string().min(1).max(512) })).use(async ({ ctx, input, next }) => {
  const payload = await verifyLoyaltyToken({ secret: ctx.env.LOYALTY_TOKEN_SECRET, token: input.token });
  if (payload?.t !== "pass" || payload.rid !== ctx.tenant.restaurantId) throw new TRPCError({ code: "UNAUTHORIZED" });
  const row = await ctx.db
    .select({ membership: clubMemberships, plan: clubPlans })
    .from(clubMemberships)
    .innerJoin(clubPlans, eq(clubPlans.id, clubMemberships.planId))
    .where(eq(clubMemberships.id, payload.mid))
    .get();
  if (row?.membership.tokenVersion !== payload.tv) throw new TRPCError({ code: "UNAUTHORIZED" });
  const { account } = ctx.club;
  const membership = account ? await refresh(ctx, { membership: row.membership, account }) : row.membership;
  return next({ ctx: { ...ctx, account, membership, plan: row.plan } });
});

type MemberContext = ClubContext & {
  club: Awaited<ReturnType<typeof clubOf>>;
  account: string | null;
  membership: Membership;
  plan: Plan;
};

async function passView(ctx: MemberContext) {
  const { membership, plan, club, account } = ctx;
  const day = localDay(club.restaurant.timezone);
  const used = await usedInWindow(ctx.db, { membership, plan, day });
  const last = await ctx.db
    .select({ at: clubRedemptions.createdAt })
    .from(clubRedemptions)
    .where(and(eq(clubRedemptions.membershipId, membership.id), isNull(clubRedemptions.undoneAt)))
    .orderBy(desc(clubRedemptions.createdAt))
    .get();
  let invoiceUrl: string | null = null;
  // A failed renewal: the invoice's hosted page takes another card.
  if (account && ["past_due", "unpaid"].includes(membership.status)) {
    const subscription = await stripeOf(ctx.env).subscriptions.retrieve(
      membership.stripeSubscriptionId,
      { expand: ["latest_invoice"] },
      { stripeAccount: account },
    );
    const invoice = subscription.latest_invoice;
    invoiceUrl = typeof invoice === "object" ? (invoice?.hosted_invoice_url ?? null) : null;
  }
  return {
    restaurantName: club.restaurant.name,
    planName: plan.name,
    itemLabel: plan.itemLabel,
    quantity: plan.quantity,
    window: plan.window,
    email: maskEmail(membership.email),
    status: membership.status,
    active: membership.status === "active",
    cancelAtPeriodEnd: membership.cancelAtPeriodEnd,
    currentPeriodEnd: membership.currentPeriodEnd,
    left: Math.max(0, plan.quantity - used),
    lastRedeemedAt: last?.at ?? null,
    invoiceUrl,
  };
}

function publicPlan(plan: Plan) {
  const { id: planId, name, description, itemLabel, quantity, window, priceAmount, currency } = plan;
  return { id: planId, name, description, itemLabel, quantity, window, priceAmount, currency };
}

export const clubRouter = router({
  /** Plans on offer and the legal details the terms page fills in. */
  plans: guest.query(async ({ ctx }) => {
    const { restaurant, open } = ctx.club;
    const plans = open
      ? await ctx.db
          .select()
          .from(clubPlans)
          .where(and(eq(clubPlans.restaurantId, restaurant.id), isNull(clubPlans.archivedAt)))
          .orderBy(clubPlans.priceAmount)
      : [];
    return {
      open: plans.length > 0,
      plans: plans.map((plan) => publicPlan(plan)),
      legal: {
        name: restaurant.legalName ?? restaurant.name,
        taxId: restaurant.taxId,
        address: restaurant.legalAddress,
        email: restaurant.dataProtectionEmail,
      },
    };
  }),
  checkout: guest.input(checkoutInput).mutation(async ({ ctx, input }) => {
    const { club, tenant, db, env } = ctx;
    if (await limited(env.ORDER_LIMITER, `club:${ip(ctx.request)}`)) fail("TOO_MANY_REQUESTS");
    const offered = and(
      eq(clubPlans.id, input.planId),
      eq(clubPlans.restaurantId, tenant.restaurantId),
      isNull(clubPlans.archivedAt),
    );
    const plan = await db.select().from(clubPlans).where(offered).get();
    if (!club.open || !club.account || !plan?.stripeProductId) fail("PRECONDITION_FAILED", "CLOSED");
    const current = await db
      .select({ id: clubMemberships.id })
      .from(clubMemberships)
      .where(liveMembership(tenant.restaurantId, input.email))
      .get();
    if (current) fail("CONFLICT", "ALREADY_MEMBER");
    const host = input.host;
    const stripeLocale = locales.find((l) => l === input.locale);
    const base = `https://${host}/${input.locale}/club`;
    const session = await stripeOf(env).checkout.sessions.create(
      {
        mode: "subscription",
        // A filter on what the account offers: cards (with Apple Pay and Google Pay) and Link, no BNPL or Amazon Pay.
        allowed_payment_method_types: ["card", "link"],
        customer_email: input.email,
        locale: stripeLocale ?? "auto",
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: plan.currency.toLowerCase(),
              unit_amount: plan.priceAmount,
              product: plan.stripeProductId,
              recurring: { interval: "month" },
            },
          },
        ],
        metadata: { kind: "club", planId: plan.id, host, locale: input.locale },
        subscription_data: { metadata: { kind: "club", planId: plan.id } },
        custom_text: {
          submit: {
            message:
              input.locale === "en"
                ? `Renews monthly until you cancel from your pass. Terms: ${base}/condiciones`
                : `Se renueva cada mes hasta que lo canceles desde tu pase. Condiciones: ${base}/condiciones`,
          },
        },
        success_url: `https://${host}${passPath(input.locale)}?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: base,
      },
      { stripeAccount: club.account },
    );
    if (!session.url) throw new TRPCError({ code: "BAD_GATEWAY" });
    return { url: session.url };
  }),
  /** The guest is back from Checkout: record the membership now and remember the pass on this device. */
  claim: guest.input(claimInput).mutation(async ({ ctx, input }) => {
    const { account } = ctx.club;
    if (!account) fail("NOT_FOUND");
    const session = await stripeOf(ctx.env).checkout.sessions.retrieve(input.sessionId, {}, { stripeAccount: account });
    if (session.metadata?.kind !== "club" || session.created * 1000 < Date.now() - CLAIM_WINDOW_MS) fail("NOT_FOUND");
    const membership = await join(ctx, { session, account });
    if (membership?.restaurantId !== ctx.tenant.restaurantId) fail("NOT_FOUND");
    return { token: await passToken(ctx.env, membership) };
  }),
  pass: member.query(({ ctx }) => passView(ctx)),
  redeem: member.input(redeemInput).mutation(async ({ ctx, input }) => {
    const { db, env, membership, plan, club } = ctx;
    if (await limited(env.LOYALTY_CODE_LIMITER, `club:${membership.id}`)) fail("TOO_MANY_REQUESTS");
    if (membership.status !== "active") fail("PRECONDITION_FAILED", "INACTIVE");
    const branches = await listBranches({ db, restaurantId: membership.restaurantId });
    const branchId = await verifyVenueCode({
      secret: env.LOYALTY_TOKEN_SECRET,
      restaurantId: membership.restaurantId,
      branchIds: branches.map((b) => b.id),
      code: input.venueCode,
    });
    if (!branchId) throw new TRPCError({ code: "BAD_REQUEST", message: "WRONG_CODE" });
    const now = Date.now();
    const day = localDay(club.restaurant.timezone, now);
    if (!(await insertRedemption(db, { membership, plan, day, branchId, now }))) fail("CONFLICT", "USED_UP");
    return passView(ctx);
  }),
  /** Same answer whether or not the email is a member, so it can't be used to find members. */
  resendPass: guest.input(resendInput).mutation(async ({ ctx, input }) => {
    const limits = await Promise.all([
      ctx.env.ORDER_LIMITER.limit({ key: `club:${ip(ctx.request)}` }),
      ctx.env.ORDER_EMAIL_LIMITER.limit({ key: `club:${ctx.tenant.restaurantId}:${await tokenHash(input.email)}` }),
    ]);
    if (limits.some((r) => !r.success)) fail("TOO_MANY_REQUESTS");
    const row = await ctx.db
      .select({ membership: clubMemberships, plan: clubPlans })
      .from(clubMemberships)
      .innerJoin(clubPlans, eq(clubPlans.id, clubMemberships.planId))
      .where(liveMembership(ctx.tenant.restaurantId, input.email))
      .orderBy(desc(clubMemberships.createdAt))
      .get();
    if (!row) return;
    // Signs out the member's other devices (ADR 0016).
    const membership = await ctx.db
      .update(clubMemberships)
      .set({ tokenVersion: sql`${clubMemberships.tokenVersion} + 1` })
      .where(eq(clubMemberships.id, row.membership.id))
      .returning()
      .get();
    if (!membership) return;
    await emailPass(ctx, {
      membership,
      host: input.host,
      locale: input.locale,
      restaurantName: ctx.club.restaurant.name,
      planName: row.plan.name,
    });
  }),
  /** Cancel at period end, or take it back before then. */
  setCancel: member.input(cancelInput).mutation(async ({ ctx, input }) => {
    if (!ctx.account || ended.includes(ctx.membership.status)) fail("PRECONDITION_FAILED");
    const subscription = await stripeOf(ctx.env).subscriptions.update(
      ctx.membership.stripeSubscriptionId,
      { cancel_at_period_end: input.cancel },
      { stripeAccount: ctx.account },
    );
    const membership = (await syncSubscription(ctx, subscription)) ?? ctx.membership;
    return passView({ ...ctx, membership });
  }),
});

function staff(permission: Permission) {
  return tenantProcedure.use(({ ctx, next }) => {
    requirePermission(ctx.tenant, permission);
    return next();
  });
}
const manager = staff("loyalty.manage");
const operator = staff("loyalty.operate");

const planInput = z.object({
  id: id.optional(),
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(300).nullable(),
  itemLabel: z.string().trim().min(1).max(80),
  dishId: id.nullable(),
  quantity: z.number().int().min(1).max(10),
  window: z.enum(clubWindows),
  priceAmount: z.number().int().min(50).max(100_000),
});

export const adminClubRouter = router({
  overview: manager.query(async ({ ctx }) => {
    const { restaurant, connected } = await clubOf(ctx, ctx.tenant.restaurantId);
    const plans = await ctx.db
      .select({ plan: clubPlans, members: count(clubMemberships.id) })
      .from(clubPlans)
      .leftJoin(
        clubMemberships,
        and(eq(clubMemberships.planId, clubPlans.id), notInArray(clubMemberships.status, ended)),
      )
      .where(eq(clubPlans.restaurantId, restaurant.id))
      .groupBy(clubPlans.id)
      .orderBy(clubPlans.archivedAt, clubPlans.priceAmount);
    return {
      enabled: restaurant.clubEnabled,
      connected,
      currency: restaurant.sourceCurrency,
      plans: plans.map(({ plan, members }) => ({ ...plan, members })),
    };
  }),
  /** New plans get their Stripe product here; a price edit applies to members who join from now on. */
  savePlan: manager.input(planInput).mutation(async ({ ctx, input }) => {
    const restaurantId = ctx.tenant.restaurantId;
    const { restaurant, account, connected } = await clubOf(ctx, restaurantId);
    if (!account || !connected) fail("PRECONDITION_FAILED", "Conecta Stripe antes de crear planes");
    if (input.dishId && !(await dishBelongsToRestaurant({ db: ctx.db, restaurantId, dishId: input.dishId })))
      fail("NOT_FOUND");
    const now = Date.now();
    const { id: planId, ...values } = input;
    const current = planId
      ? await ctx.db
          .select()
          .from(clubPlans)
          .where(and(eq(clubPlans.id, planId), eq(clubPlans.restaurantId, restaurantId)))
          .get()
      : null;
    if (planId && !current) fail("NOT_FOUND");
    const rowId = current?.id ?? crypto.randomUUID();
    const products = stripeOf(ctx.env).products;
    const product = { name: `${restaurant.name} · ${input.name}`, metadata: { planId: rowId } };
    let stripeProductId = current?.stripeProductId;
    if (stripeProductId && current?.name !== input.name)
      await products.update(stripeProductId, { name: product.name }, { stripeAccount: account });
    if (!stripeProductId) {
      const created = await products.create(product, {
        stripeAccount: account,
        idempotencyKey: `club-product:${rowId}`,
      });
      stripeProductId = created.id;
    }
    await ctx.db
      .insert(clubPlans)
      .values({
        id: rowId,
        restaurantId,
        ...values,
        currency: restaurant.sourceCurrency,
        stripeProductId,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({ target: clubPlans.id, set: { ...values, stripeProductId, updatedAt: now } });
    await bumpPublicContentVersionForRestaurant({ ...ctx, restaurantId });
    return { id: rowId };
  }),
  /** Hidden from new guests; current members keep it until they cancel. */
  archivePlan: manager.input(z.object({ id })).mutation(async ({ ctx, input }) => {
    const restaurantId = ctx.tenant.restaurantId;
    await ctx.db
      .update(clubPlans)
      .set({ archivedAt: Date.now() })
      .where(and(eq(clubPlans.id, input.id), eq(clubPlans.restaurantId, restaurantId)));
    await bumpPublicContentVersionForRestaurant({ ...ctx, restaurantId });
  }),
  // ponytail: newest 500; add paging when a club outgrows it.
  members: manager.query(({ ctx }) =>
    ctx.db
      .select({
        id: clubMemberships.id,
        email: clubMemberships.email,
        planName: clubPlans.name,
        status: clubMemberships.status,
        cancelAtPeriodEnd: clubMemberships.cancelAtPeriodEnd,
        currentPeriodEnd: clubMemberships.currentPeriodEnd,
        createdAt: clubMemberships.createdAt,
      })
      .from(clubMemberships)
      .innerJoin(clubPlans, eq(clubPlans.id, clubMemberships.planId))
      .where(eq(clubMemberships.restaurantId, ctx.tenant.restaurantId))
      .orderBy(desc(clubMemberships.createdAt))
      .limit(500),
  ),
  today: operator.input(z.object({ branchId: id })).query(async ({ ctx, input }) => {
    const restaurantId = ctx.tenant.restaurantId;
    await assertBranchAccess({ db: ctx.db, restaurantId, branchId: input.branchId });
    const timezone = await ctx.db
      .select({ tz: restaurants.timezone })
      .from(restaurants)
      .where(eq(restaurants.id, restaurantId))
      .get();
    const today = and(
      eq(clubRedemptions.restaurantId, restaurantId),
      eq(clubRedemptions.branchId, input.branchId),
      eq(clubRedemptions.localDay, localDay(timezone?.tz ?? "Europe/Madrid")),
    );
    return ctx.db
      .select({
        id: clubRedemptions.id,
        createdAt: clubRedemptions.createdAt,
        undoneAt: clubRedemptions.undoneAt,
        email: clubMemberships.email,
        itemLabel: clubPlans.itemLabel,
      })
      .from(clubRedemptions)
      .innerJoin(clubMemberships, eq(clubMemberships.id, clubRedemptions.membershipId))
      .innerJoin(clubPlans, eq(clubPlans.id, clubMemberships.planId))
      .where(today)
      .orderBy(desc(clubRedemptions.createdAt));
  }),
  undo: operator.input(z.object({ id })).mutation(async ({ ctx, input }) => {
    await ctx.db
      .update(clubRedemptions)
      .set({ undoneAt: Date.now(), undoneBy: ctx.tenant.membershipId })
      .where(
        and(
          eq(clubRedemptions.id, input.id),
          eq(clubRedemptions.restaurantId, ctx.tenant.restaurantId),
          isNull(clubRedemptions.undoneAt),
        ),
      );
  }),
});

const restaurantInput = z.object({ restaurantId: id });
const switchInput = restaurantInput.extend({ enabled: z.boolean() });
export const labClubRouter = router({
  enabled: labProcedure.input(restaurantInput).query(async ({ ctx, input }) => {
    const row = await ctx.db
      .select({ on: restaurants.clubEnabled })
      .from(restaurants)
      .where(eq(restaurants.id, input.restaurantId))
      .get();
    return Boolean(row?.on);
  }),
  setEnabled: labProcedure.input(switchInput).mutation(async ({ ctx, input: { restaurantId, enabled } }) => {
    const row = await ctx.db
      .update(restaurants)
      .set({ clubEnabled: enabled })
      .where(and(eq(restaurants.id, restaurantId), eq(restaurants.countryCode, "ESP")))
      .returning({ id: restaurants.id })
      .get();
    if (!row) throw new TRPCError({ code: "BAD_REQUEST", message: "El club solo está disponible en España" });
    await bumpPublicContentVersionForRestaurant({ ...ctx, restaurantId });
  }),
});
