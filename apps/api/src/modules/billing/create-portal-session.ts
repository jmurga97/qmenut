import { getBranchSubscription, getStripeCustomer } from "@qmenut/db/repositories/billing.repository";
import { TRPCError } from "@trpc/server";

import { assertPlanAllowed } from "./create-checkout-session";
import { StripeProvider } from "../../lib/stripe/stripe-provider";
import { assertBranchAccess } from "../admin-tenant/assert-branch-access";

import type { RuntimeEnv } from "../../config/env/schema";
import type { DrizzleDb } from "@qmenut/db/client";
import type { PlanCode } from "@qmenut/db/repositories/billing.repository";

interface CreatePortalSessionInput {
  db: DrizzleDb;
  env: RuntimeEnv;
  restaurantId: string;
}

export async function createPortalSession({
  db,
  env,
  restaurantId,
}: CreatePortalSessionInput): Promise<{ url: string }> {
  const customer = await getStripeCustomer({ db, restaurantId });

  if (!customer) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Todavía no hay ninguna suscripción" });
  }

  const stripe = StripeProvider.getInstance().getClient(env);
  const session = await stripe.billingPortal.sessions.create({
    customer: customer.stripeCustomerId,
    return_url: `${env.ADMIN_APP_URL}/billing`,
  });

  return { url: session.url };
}

interface CreatePlanChangeSessionInput extends CreatePortalSessionInput {
  branchId: string;
  planCode: PlanCode;
}

/** The Customer Portal confirms the cancellation that moves a Business branch to free Basic; the webhook applies it. */
export async function createPlanChangeSession({
  db,
  env,
  restaurantId,
  branchId,
  planCode,
}: CreatePlanChangeSessionInput): Promise<{ url: string }> {
  await assertBranchAccess({ db, restaurantId, branchId });
  await assertPlanAllowed({ db, restaurantId, planCode });

  const [subscription, customer] = await Promise.all([
    getBranchSubscription({ db, restaurantId, branchId }),
    getStripeCustomer({ db, restaurantId }),
  ]);

  if (!subscription?.stripeSubscriptionId || subscription.status === "canceled" || !customer) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "La sucursal no tiene una suscripción activa" });
  }

  // Business is the only paid plan, so an active Stripe subscription can only move to free Basic.
  if (planCode !== "basic") {
    throw new TRPCError({ code: "BAD_REQUEST", message: "La sucursal ya está en ese plan" });
  }

  const stripe = StripeProvider.getInstance().getClient(env);
  const session = await stripe.billingPortal.sessions.create({
    customer: customer.stripeCustomerId,
    return_url: `${env.ADMIN_APP_URL}/billing`,
    flow_data: {
      type: "subscription_cancel",
      subscription_cancel: { subscription: subscription.stripeSubscriptionId },
    },
  });

  return { url: session.url };
}
