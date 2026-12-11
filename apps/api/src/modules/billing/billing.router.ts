import { PLAN_CODES } from "@qmenut/permissions";
import { z } from "zod";

import { createCheckoutSession, startBusinessTrial } from "./create-checkout-session";
import { createPlanChangeSession, createPortalSession } from "./create-portal-session";
import { getBillingOverview } from "./get-billing-overview";
import { router, tenantProcedure } from "../../trpc/trpc";
import { requirePermission } from "../admin-tenant/require-permission";

const branchSchema = z.object({ branchId: z.string().trim().min(1) });
const planChoiceSchema = branchSchema.extend({ planCode: z.enum(PLAN_CODES) });

export const billingRouter = router({
  overview: tenantProcedure.query(({ ctx }) => {
    requirePermission(ctx.tenant, "billing.manage");
    return getBillingOverview({ db: ctx.db, restaurantId: ctx.tenant.restaurantId });
  }),
  checkout: tenantProcedure.input(planChoiceSchema).mutation(({ ctx, input }) => {
    requirePermission(ctx.tenant, "billing.manage");
    return createCheckoutSession({
      db: ctx.db,
      env: ctx.env,
      restaurantId: ctx.tenant.restaurantId,
      userEmail: ctx.session.user.email,
      branchId: input.branchId,
      planCode: input.planCode,
    });
  }),
  startTrial: tenantProcedure.input(branchSchema).mutation(({ ctx, input }) => {
    requirePermission(ctx.tenant, "billing.manage");
    return startBusinessTrial({
      db: ctx.db,
      env: ctx.env,
      restaurantId: ctx.tenant.restaurantId,
      branchId: input.branchId,
    });
  }),
  changePlan: tenantProcedure.input(planChoiceSchema).mutation(({ ctx, input }) => {
    requirePermission(ctx.tenant, "billing.manage");
    return createPlanChangeSession({
      db: ctx.db,
      env: ctx.env,
      restaurantId: ctx.tenant.restaurantId,
      branchId: input.branchId,
      planCode: input.planCode,
    });
  }),
  portal: tenantProcedure.mutation(({ ctx }) => {
    requirePermission(ctx.tenant, "billing.manage");
    return createPortalSession({ db: ctx.db, env: ctx.env, restaurantId: ctx.tenant.restaurantId });
  }),
});
