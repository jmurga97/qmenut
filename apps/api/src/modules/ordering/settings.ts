import { reportedMethodsSchema } from "@qmenut/db/domain/ordering";
import { branchOrdering, orderingCategories } from "@qmenut/db/repositories/ordering.repository";
import { categories } from "@qmenut/db/schema/menu";
import { branchOrderingSettings as settings } from "@qmenut/db/schema/ordering";
import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { bumpPublicContentVersionForBranch } from "../../lib/public-content-version";
import { router, labProcedure, tenantProcedure } from "../../trpc/trpc";
import { assertBranchAccess } from "../admin-tenant/assert-branch-access";
import { requirePermission } from "../admin-tenant/require-permission";

import type { RuntimeEnv } from "../../config/env/schema";

export const branchInput = z.object({ branchId: z.string().min(1) });
export type BranchInfo = NonNullable<Awaited<ReturnType<typeof branchOrdering>>>;
export function fakePayments(env: RuntimeEnv, host: string | null) {
  return (
    env.NODE_ENV !== "production" && env.ORDERING_FAKE_PAYMENTS === "true" && host?.endsWith(".localhost") === true
  );
}
export function paymentAccount(env: RuntimeEnv, info: BranchInfo) {
  if (info.country !== "ESP") return null;
  if (fakePayments(env, info.branch.customDomain)) return "local";
  return env.STRIPE_CONNECT_WEBHOOK_SECRET && info.account?.status === "connected"
    ? info.account.stripeAccountId
    : null;
}
const accessInput = branchInput.extend({ granted: z.boolean() });
export const labOrderingRouter = router({
  access: labProcedure.input(branchInput).query(async ({ ctx, input }) => {
    const info = await branchOrdering(ctx.db, input.branchId);
    return info?.settings?.grantedAt ?? null;
  }),
  setAccess: labProcedure.input(accessInput).mutation(async ({ ctx, input: { branchId, granted } }) => {
    const info = await branchOrdering(ctx.db, branchId);
    if (!info || !["ESP", "VEN"].includes(info.country)) throw new TRPCError({ code: "BAD_REQUEST" });
    const restaurantId = info.branch.restaurantId;
    const values = { accessGranted: granted, grantedAt: granted ? (info.settings?.grantedAt ?? Date.now()) : null };
    await ctx.db
      .insert(settings)
      .values({ branchId, restaurantId, ...values })
      .onConflictDoUpdate({ target: settings.branchId, set: values });
    await bumpPublicContentVersionForBranch({ ...ctx, branchId, restaurantId });
  }),
});
export const operator = tenantProcedure.input(branchInput).use(async ({ ctx, input: { branchId }, next }) => {
  requirePermission(ctx.tenant, "ordering.operate");
  const restaurantId = ctx.tenant.restaurantId;
  await assertBranchAccess({ ...ctx, restaurantId, branchId });
  const info = await branchOrdering(ctx.db, branchId);
  if (!info) throw new TRPCError({ code: "NOT_FOUND" });
  return next({ ctx: { ...ctx, info, branchId, restaurantId } });
});
const granted = operator.use(({ ctx, next }) => {
  if (!ctx.info.settings?.accessGranted) throw new TRPCError({ code: "FORBIDDEN" });
  return next();
});
const manager = granted.use(({ ctx, next }) => {
  requirePermission(ctx.tenant, "ordering.manage");
  return next();
});
export const controls = {
  settings: operator.query(async ({ ctx }) => {
    const { settings: row } = ctx.info;
    if (!row?.accessGranted) return null;
    const groups = await orderingCategories(ctx.db, ctx.branchId);
    return {
      ...row,
      connected: Boolean(paymentAccount(ctx.env, ctx.info)),
      // Reported payments are for Venezuela, where there is no Stripe.
      canReport: ctx.info.country === "VEN",
      categories: groups.map(({ id, name, closedForOrdering }) => ({
        id,
        name,
        closedForOrdering,
      })),
    };
  }),
  saveSettings: manager
    .input(
      z.object({
        isEnabled: z.boolean(),
        payOnline: z.boolean(),
        payInPerson: z.boolean(),
        reportedMethods: reportedMethodsSchema.nullable(),
        prepMinutes: z.number().int().min(5).max(120),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { isEnabled, payOnline, payInPerson, prepMinutes } = input;
      const methods = input.reportedMethods;
      const reportedMethods = methods && Object.values(methods).some(Boolean) ? methods : null;
      if (
        (!payInPerson && !payOnline && !reportedMethods) ||
        (payOnline && !paymentAccount(ctx.env, ctx.info)) ||
        (reportedMethods && ctx.info.country !== "VEN")
      )
        throw new TRPCError({ code: "BAD_REQUEST" });
      await ctx.db
        .update(settings)
        .set({ isEnabled, payInPerson, payOnline, reportedMethods, prepMinutes })
        .where(and(eq(settings.branchId, ctx.branchId), eq(settings.accessGranted, true)));
      await bumpPublicContentVersionForBranch(ctx);
    }),
  setCategoryOrdering: manager
    .input(z.object({ categoryId: z.string(), closed: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const row = await ctx.db
        .update(categories)
        .set({ closedForOrdering: input.closed })
        .where(and(eq(categories.branchId, ctx.branchId), eq(categories.id, input.categoryId)))
        .returning({ id: categories.id })
        .get();
      if (!row) throw new TRPCError({ code: "NOT_FOUND" });
      await bumpPublicContentVersionForBranch(ctx);
    }),
  setPaused: granted.input(z.object({ paused: z.boolean() })).mutation(async ({ ctx, input }) => {
    await ctx.db
      .update(settings)
      .set({
        pausedAt: input.paused ? Date.now() : null,
        pausedBy: input.paused ? "staff" : null,
        consecutiveExpired: 0,
      })
      .where(eq(settings.branchId, ctx.branchId));
  }),
};
