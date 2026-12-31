import { normalizeTenantHost } from "@qmenut/db/domain/tenant";
import {
  claimDemoTenant,
  createSignupTenant,
  findClaimableDemo,
  hasAnyMembership,
  isHostTaken,
} from "@qmenut/db/repositories/trials.repository";
import { isInternalSupportEmail } from "@qmenut/permissions";
import { buildDefaultTenantThemeConfig } from "@qmenut/ui/theme/tenant-theme-config";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { createAuth, sendSignupCode } from "../../auth/create-auth";
import { FOUNDER_SLOTS, founderSlotsLeft } from "../../lib/billing/founders";
import {
  demoClaimedAlertEmail,
  demoClaimedWelcomeEmail,
  signupAlertEmail,
  welcomeEmail,
} from "../../lib/email/account-emails";
import { sendEmail } from "../../lib/email/email";
import { captureException } from "../../lib/observability";
import { bumpPublicContentVersion, getTheme, putTheme } from "../../lib/theme/tenant-theme-store";
import { publicProcedure, router } from "../../trpc/trpc";
import { syncBasicThemeFlag } from "../billing/sync-subscription-state";

import type { RuntimeEnv } from "../../config/env/schema";
import type { DrizzleDb } from "@qmenut/db/client";

// The team inbox told about every self-serve sign-up.
const SIGNUP_ALERT_TO = "murgapja@pm.me";
const DEMO_TRIAL_DAYS = 14;
const DAY_MS = 86_400_000;

const COUNTRIES = {
  ESP: { sourceCurrency: "EUR", timezone: "Europe/Madrid" },
  VEN: { sourceCurrency: "USD", timezone: "America/Caracas" },
} as const;

// Our own hosts and the template showcase tenants; a signup can never shadow them.
const RESERVED_SLUGS = new Set([
  "admin",
  "api",
  "app",
  "assets",
  "blog",
  "cafe",
  "cdn",
  "demo",
  "dev",
  "email-hooks",
  "fast",
  "fine",
  "her",
  "lab",
  "landing",
  "mail",
  "media",
  "qmenut",
  "referidos",
  "soporte",
  "static",
  "status",
  "tapas",
  "www",
]);

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/, "Usa de 3 a 40 letras, números o guiones");
const emailSchema = z.email().trim().toLowerCase().max(254);

const createRestaurantInput = z.object({
  email: emailSchema,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/),
  restaurant: z.object({
    name: z.string().trim().min(2).max(80),
    countryCode: z.enum(["ESP", "VEN"]),
    slug: slugSchema,
  }),
  owner: z.object({
    name: z.string().trim().min(2).max(80),
    phone: z
      .string()
      .trim()
      .regex(/^\+[1-9]\d{7,14}$/, "Teléfono con prefijo, p. ej. +584121234567"),
    marketingConsent: z.boolean(),
  }),
  termsAccepted: z.literal(true),
  // utm_source the visitor landed with; anything odd is dropped rather than failing the sign-up.
  source: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]{1,60}$/)
    .nullish()
    .catch(null),
});

function signupHost(env: RuntimeEnv, slug: string): string {
  return normalizeTenantHost(`${slug}${env.TRIAL_HOST_SUFFIX}`);
}

function demoHostSuffix(env: RuntimeEnv): string {
  return `.dev${env.TRIAL_HOST_SUFFIX}`;
}

function publicWebUrl(host: string): string {
  return host.endsWith(".localhost") ? `http://${host}:5173/` : `https://${host}/`;
}

async function slugProblem({ env, db, slug }: { env: RuntimeEnv; db: DrizzleDb; slug: string }) {
  if (RESERVED_SLUGS.has(slug)) return "Ese nombre está reservado";
  if (await isHostTaken({ db, host: signupHost(env, slug) })) return "Ese nombre ya está en uso";
  return null;
}

async function verifyTurnstile({ env, request, token }: { env: RuntimeEnv; request: Request; token: string }) {
  if (!env.TURNSTILE_SECRET_KEY) return false;
  const body = new FormData();
  body.append("secret", env.TURNSTILE_SECRET_KEY);
  body.append("response", token);
  const ip = request.headers.get("cf-connecting-ip");
  if (ip) body.append("remoteip", ip);
  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
  const result: { success?: boolean } = await response.json();
  return result.success === true;
}

async function checkSubdomain({
  env,
  db,
  slug,
  name,
  countryCode,
}: {
  env: RuntimeEnv;
  db: DrizzleDb;
  slug: string;
  name?: string;
  countryCode?: "ESP" | "VEN";
}) {
  const parsed = slugSchema.safeParse(slug);
  if (!parsed.success) {
    return { host: null, problem: parsed.error.issues[0]?.message ?? "No es válido", demoReady: false };
  }
  const host = signupHost(env, parsed.data);
  const problem = await slugProblem({ env, db, slug: parsed.data });
  if (problem) return { host, problem, demoReady: false };

  const demo = await findClaimableDemo({
    db,
    demoHostSuffix: demoHostSuffix(env),
    slug: parsed.data,
    name,
    countryCode,
    reservedSlugs: RESERVED_SLUGS,
  });
  return { host, problem: null, demoReady: Boolean(demo) };
}

async function copyDemoThemeToLiveHost({
  env,
  fromHost,
  toHost,
}: {
  env: RuntimeEnv;
  fromHost: string;
  toHost: string;
}): Promise<void> {
  try {
    const existing = await getTheme(env, fromHost);
    // Claimed demos start on a 14-day Business trial, so strip any Basic flag while keeping the demo look.
    await putTheme({
      config: { ...(existing ?? buildDefaultTenantThemeConfig("qmenut")), plan: undefined },
      env,
      host: toHost,
    });
    await Promise.all([bumpPublicContentVersion(env, toHost), bumpPublicContentVersion(env, fromHost)]);
  } catch (error) {
    console.error(`No se pudo mover el tema de ${fromHost} a ${toHost}`, error);
  }
}

async function tryClaimDemo({
  db,
  env,
  executionCtx,
  host,
  userId,
  input,
}: {
  db: DrizzleDb;
  env: RuntimeEnv;
  executionCtx: ExecutionContext;
  host: string;
  userId: string;
  input: z.output<typeof createRestaurantInput>;
}): Promise<{ host: string; claimedDemo: true; adminUrl: string } | null> {
  const demo = await findClaimableDemo({
    db,
    demoHostSuffix: demoHostSuffix(env),
    slug: input.restaurant.slug,
    name: input.restaurant.name,
    countryCode: input.restaurant.countryCode,
    reservedSlugs: RESERVED_SLUGS,
  });
  if (!demo) return null;

  const signupSource = input.source ? `demo-claim:${input.source}` : "demo-claim";
  let result;
  try {
    result = await claimDemoTenant({
      db,
      demo,
      host,
      owner: { userId, phone: input.owner.phone, marketingConsent: input.owner.marketingConsent },
      signupSource,
      trialEndsAt: Date.now() + DEMO_TRIAL_DAYS * DAY_MS,
    });
  } catch (error) {
    if (await isHostTaken({ db, host })) {
      throw new TRPCError({ code: "CONFLICT", message: "Ese nombre ya está en uso" });
    }
    throw error;
  }

  if (!result.claimed) {
    if (await isHostTaken({ db, host })) {
      throw new TRPCError({ code: "CONFLICT", message: "Ese nombre ya está en uso" });
    }
    return null;
  }

  await copyDemoThemeToLiveHost({ env, fromHost: demo.demoHost, toHost: host });

  const adminUrl = `${env.ADMIN_APP_URL}/menu`;
  const webUrl = publicWebUrl(host);
  const { name: ownerName, phone } = input.owner;
  const { email } = input;
  const welcome = demoClaimedWelcomeEmail({
    ownerName,
    restaurantName: demo.restaurantName,
    webUrl,
    adminUrl,
    trialDays: DEMO_TRIAL_DAYS,
  });
  const alert = demoClaimedAlertEmail({
    restaurantName: demo.restaurantName,
    ownerName,
    email,
    phone,
    countryCode: demo.countryCode,
    previousHost: demo.demoHost,
    host,
    webUrl,
    stands: result.stands,
  });
  executionCtx.waitUntil(
    Promise.all([sendEmail(env, { to: email, ...welcome }), sendEmail(env, { to: SIGNUP_ALERT_TO, ...alert })]).catch(
      (error: unknown) => captureException(error, { module: "signup-emails" }),
    ),
  );

  return { host, claimedDemo: true, adminUrl: `${env.ADMIN_APP_URL}/branch?bienvenida=1&demo=1` };
}

const SLUG_INPUT = z.object({
  slug: z.string(),
  name: z.string().trim().max(80).optional(),
  countryCode: z.enum(["ESP", "VEN"]).optional(),
});
const REQUEST_CODE_INPUT = z.object({ email: emailSchema, turnstileToken: z.string().min(1).max(2048) });

async function assertNotLimited(env: RuntimeEnv, request: Request): Promise<void> {
  const key = request.headers.get("cf-connecting-ip") ?? "unknown";
  const { success } = await env.SIGNUP_LIMITER.limit({ key });
  if (!success) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Demasiados intentos. Espera un minuto." });
}

/** Public, called by the landing at qmenut.app/empezar. Nothing is written until the email code checks out. */
export const signupRouter = router({
  founders: publicProcedure.query(async ({ ctx }) => ({
    total: FOUNDER_SLOTS,
    left: await founderSlotsLeft(ctx.db),
  })),

  checkSubdomain: publicProcedure.input(SLUG_INPUT).query(({ ctx, input }) =>
    checkSubdomain({
      env: ctx.env,
      db: ctx.db,
      slug: input.slug,
      name: input.name,
      countryCode: input.countryCode,
    }),
  ),

  requestCode: publicProcedure.input(REQUEST_CODE_INPUT).mutation(async ({ ctx, input }) => {
    await assertNotLimited(ctx.env, ctx.request);
    if (!(await verifyTurnstile({ env: ctx.env, request: ctx.request, token: input.turnstileToken }))) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "No pudimos comprobar que no eres un robot. Reintenta." });
    }
    if (isInternalSupportEmail(input.email)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Usa el correo del restaurante" });
    }
    await sendSignupCode({ db: ctx.db, env: ctx.env, email: input.email });
    return { sent: true };
  }),

  createRestaurant: publicProcedure.input(createRestaurantInput).mutation(async ({ ctx, input }) => {
    await assertNotLimited(ctx.env, ctx.request);
    const problem = await slugProblem({ env: ctx.env, db: ctx.db, slug: input.restaurant.slug });
    if (problem) throw new TRPCError({ code: "CONFLICT", message: problem });

    // Verifies the code, creates the user if new and opens the session in one Better Auth call.
    let userId: string;
    try {
      const { headers, response } = await createAuth({
        db: ctx.db,
        env: ctx.env,
        allowSignUp: true,
      }).api.signInEmailOTP({
        body: { email: input.email, otp: input.code, name: input.owner.name },
        headers: ctx.request.headers,
        returnHeaders: true,
      });
      headers.forEach((value, name) => {
        if (name === "set-cookie") ctx.resHeaders.append(name, value);
      });
      userId = response.user.id;
    } catch {
      throw new TRPCError({ code: "BAD_REQUEST", message: "El código no es correcto o ha caducado" });
    }

    // One restaurant per email, forever. The session stays open, so the panel shows the restaurant they already have.
    if (await hasAnyMembership({ db: ctx.db, userId })) {
      throw new TRPCError({ code: "CONFLICT", message: "Este correo ya tiene un restaurante. Entra en el panel." });
    }

    const host = signupHost(ctx.env, input.restaurant.slug);
    const claimed = await tryClaimDemo({
      db: ctx.db,
      env: ctx.env,
      executionCtx: ctx.executionCtx,
      host,
      userId,
      input,
    });
    if (claimed) return claimed;

    try {
      await createSignupTenant({
        db: ctx.db,
        owner: { userId, phone: input.owner.phone, marketingConsent: input.owner.marketingConsent },
        restaurant: {
          name: input.restaurant.name,
          countryCode: input.restaurant.countryCode,
          ...COUNTRIES[input.restaurant.countryCode],
          signupSource: input.source,
        },
        host,
      });
    } catch (error) {
      // The unique index on custom_domain settles a race for the same name.
      if (await isHostTaken({ db: ctx.db, host })) {
        throw new TRPCError({ code: "CONFLICT", message: "Ese nombre ya está en uso" });
      }
      throw error;
    }

    // ponytail: D1 first, then KV; a failed KV write leaves the default look until the next plan change.
    try {
      await syncBasicThemeFlag({ env: ctx.env, host, planCode: "basic" });
      await bumpPublicContentVersion(ctx.env, host);
    } catch (error) {
      console.error(`No se pudo publicar el tema de ${host}`, error);
    }

    const adminUrl = `${ctx.env.ADMIN_APP_URL}/menu`;
    const webUrl = publicWebUrl(host);
    const { name: restaurantName, countryCode } = input.restaurant;
    const { name: ownerName, phone } = input.owner;
    const { email } = input;
    const welcome = welcomeEmail({ ownerName, restaurantName, webUrl, adminUrl });
    const alert = signupAlertEmail({ restaurantName, ownerName, email, phone, countryCode, webUrl });
    ctx.executionCtx.waitUntil(
      Promise.all([
        sendEmail(ctx.env, { to: email, ...welcome }),
        sendEmail(ctx.env, { to: SIGNUP_ALERT_TO, ...alert }),
      ]).catch((error: unknown) => captureException(error, { module: "signup-emails" })),
    );
    // First stop after sign-up: logo, cover photo and contact details.
    return { host, claimedDemo: false, adminUrl: `${ctx.env.ADMIN_APP_URL}/branch?bienvenida=1` };
  }),
});
