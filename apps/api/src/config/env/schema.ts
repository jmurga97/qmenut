/// <reference types="@cloudflare/workers-types" />

import { z } from "zod";

/** One push of one notification to one device, so a retry never re-sends to devices that already got it. */
export interface PushMessage {
  notificationId: string;
  deviceId: string;
}

export interface ExchangeRateWorkerBinding {
  getLatestRates(input: { currencies?: Array<"USD" | "EUR"> }): Promise<unknown>;
}

const nodeEnvSchema = z.enum(["development", "test", "production"]);

const mediaBucketSchema = z.custom<R2Bucket>(
  (value) =>
    typeof value === "object" &&
    value !== null &&
    typeof (value as { get?: unknown }).get === "function" &&
    typeof (value as { head?: unknown }).head === "function" &&
    typeof (value as { put?: unknown }).put === "function",
  "El binding MEDIA_BUCKET debe implementar get, head y put",
);

const exchangeRateWorkerBindingSchema = z.custom<ExchangeRateWorkerBinding>(
  (value) =>
    typeof value === "object" &&
    value !== null &&
    typeof (value as { getLatestRates?: unknown }).getLatestRates === "function",
  "El binding de servicio EXCHANGE_RATE_WORKER debe implementar getLatestRates",
);

const emailListSchema = z
  .string()
  .trim()
  .optional()
  .transform((value) =>
    (value ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  );

// An empty value disables an optional provider, so `--var KEY:` can switch one off over .dev.vars.
const optionalSecret = z
  .string()
  .trim()
  .optional()
  .transform((value) => value || undefined);

export const envSchema = z.object({
  ALLOWED_ORIGINS: z
    .string()
    .trim()
    .optional()
    .transform((value) =>
      value
        ?.split(",")
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  BETTER_AUTH_SECRET: z.string().min(1),
  BETTER_AUTH_URL: z.url(),
  DEEPL_API_KEY: optionalSecret,
  DEEPL_API_URL: z.url().default("https://api-free.deepl.com"),
  DEV_FIXED_OTP: z.string().trim().optional(),
  GEOCODING_LIMITER: z.custom<RateLimit>(
    (value) =>
      typeof value === "object" && value !== null && typeof (value as { limit?: unknown }).limit === "function",
    "El binding GEOCODING_LIMITER debe implementar limit",
  ),
  PUBLIC_REVIEWS_LIMITER: z.custom<RateLimit>(
    (value) =>
      typeof value === "object" && value !== null && typeof (value as { limit?: unknown }).limit === "function",
    "El binding PUBLIC_REVIEWS_LIMITER debe implementar limit",
  ),
  DB: z.custom<D1Database>((value) => typeof value === "object" && value !== null, {
    error: "El binding DB es obligatorio",
  }),
  SEND_EMAIL: z.custom<SendEmail>(
    (value) => typeof value === "object" && value !== null && typeof (value as { send?: unknown }).send === "function",
    "El binding SEND_EMAIL debe implementar send",
  ),
  // "simulate" logs referral links instead of emailing them.
  REFERRAL_DELIVERY: z.enum(["simulate", "live"]).default("simulate"),
  REFERRALS_APP_URL: z.url(),
  REFERRAL_LIMITER: z.custom<RateLimit>(
    (value) =>
      typeof value === "object" && value !== null && typeof (value as { limit?: unknown }).limit === "function",
    "El binding REFERRAL_LIMITER debe implementar limit",
  ),
  // Lab: Cloudflare Access application plus the explicit staff allowlist. Both are required to enter.
  ACCESS_TEAM_DOMAIN: optionalSecret,
  ACCESS_LAB_AUD: optionalSecret,
  LAB_STAFF_EMAILS: emailListSchema,
  // Local wrangler dev only (passed with --var); ignored when NODE_ENV is production.
  LAB_DEV_STAFF_EMAIL: optionalSecret,
  MEDIA_BUCKET: mediaBucketSchema,
  MEDIA_PUBLIC_URL: z
    .url()
    .default("https://media.qmenut.app")
    .transform((value) => value.replace(/\/+$/, "")),
  EXCHANGE_RATE_WORKER: exchangeRateWorkerBindingSchema.optional(),
  TENANT_THEME: z.custom<KVNamespace>(
    (value) => typeof value === "object" && value !== null && typeof (value as { put?: unknown }).put === "function",
    "El binding TENANT_THEME debe implementar put",
  ),
  LOYALTY_TOKEN_SECRET: z.string().min(1),
  LOYALTY_CODE_LIMITER: z.custom<RateLimit>(
    (value) =>
      typeof value === "object" && value !== null && typeof (value as { limit?: unknown }).limit === "function",
    "El binding LOYALTY_CODE_LIMITER debe implementar limit",
  ),
  RESERVATION_LIMITER: z.custom<RateLimit>(
    (value) =>
      typeof value === "object" && value !== null && typeof (value as { limit?: unknown }).limit === "function",
    "El binding RESERVATION_LIMITER debe implementar limit",
  ),
  ORDER_LIMITER: z.custom<RateLimit>(
    (value) =>
      typeof value === "object" && value !== null && typeof (value as { limit?: unknown }).limit === "function",
    "El binding ORDER_LIMITER debe implementar limit",
  ),
  ORDER_EMAIL_LIMITER: z.custom<RateLimit>(
    (value) =>
      typeof value === "object" && value !== null && typeof (value as { limit?: unknown }).limit === "function",
    "El binding ORDER_EMAIL_LIMITER debe implementar limit",
  ),
  SIGNUP_LIMITER: z.custom<RateLimit>(
    (value) =>
      typeof value === "object" && value !== null && typeof (value as { limit?: unknown }).limit === "function",
    "El binding SIGNUP_LIMITER debe implementar limit",
  ),
  // Self-serve demos live on `<slug>` + this suffix (".qmenut.app" in production).
  TRIAL_HOST_SUFFIX: z.string().trim().startsWith("."),
  // Missing: self-serve sign-up refuses every request instead of the whole API failing to boot.
  TURNSTILE_SECRET_KEY: optionalSecret,
  // Stripe coupon for the founder price (Business, first 12 months). Empty: no founder discount at checkout.
  STRIPE_CONNECT_WEBHOOK_SECRET: optionalSecret,
  ORDERING_FAKE_PAYMENTS: z.string().optional(),
  STRIPE_COUPON_FOUNDER: optionalSecret,
  STRIPE_SECRET_KEY: z.string().min(1),
  STRIPE_WEBHOOK_SECRET: z.string().min(1),
  STRIPE_PRICE_BUSINESS: z.string().min(1),
  ADMIN_APP_URL: z.url(),
  GOOGLE_PLACES_API_KEY: optionalSecret,
  NODE_ENV: nodeEnvSchema.default("development"),
  NOTIFICATIONS_QUEUE: z.custom<Queue<PushMessage>>(
    (value) => typeof value === "object" && value !== null && typeof (value as { send?: unknown }).send === "function",
    "El binding NOTIFICATIONS_QUEUE debe implementar send",
  ),
  // Production only: it has no local implementation, and only production rolls analytics up.
  ANALYTICS_SQL: z.custom<AnalyticsSQLBinding>().optional(),
  // Push stays off until all three are set; the inbox works without them.
  VAPID_PUBLIC_KEY: optionalSecret,
  VAPID_PRIVATE_KEY: optionalSecret,
  VAPID_SUBJECT: optionalSecret,
});

export type EnvBindings = z.input<typeof envSchema>;
export type RuntimeEnv = z.output<typeof envSchema>;
