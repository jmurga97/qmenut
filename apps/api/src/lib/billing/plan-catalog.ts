import { PLAN_CODES } from "@qmenut/permissions";

import type { RuntimeEnv } from "../../config/env/schema";
import type { PlanCode } from "@qmenut/db/repositories/billing.repository";

// Keep recognizing the legacy paid Basic price for existing Stripe subscriptions.
export function planCodeFor(env: RuntimeEnv, priceId: string): PlanCode | null {
  const ids = { basic: env.STRIPE_PRICE_BASIC, business: env.STRIPE_PRICE_BUSINESS };
  return PLAN_CODES.find((planCode) => ids[planCode] === priceId) ?? null;
}
