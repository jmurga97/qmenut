import { createDb } from "@qmenut/db/client";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";

import { createAuth } from "@/auth/create-auth";
import { parseEnv } from "@/config/env";
import { applyCorsHeaders, createOptionsResponse } from "@/http/cors";
import { jsonResponse } from "@/http/json";
import { captureException } from "@/lib/observability";
import { handleLocalMediaRequest } from "@/modules/admin-images/serve-local-media.http";
import { handleImageUpload } from "@/modules/admin-images/upload-image.http";
import { runAnalyticsDailyJob } from "@/modules/analytics/digest/run-analytics-daily-job";
import { handleStripeWebhook } from "@/modules/billing/handle-stripe-webhook";
import { runManualSubscriptionJobs } from "@/modules/billing/manual-subscription-jobs";
import { consumePushMessages, runNotificationMaintenance } from "@/modules/notifications/notification-jobs";
import { runOrderingJobs } from "@/modules/ordering/lifecycle";
import { connectWebhook } from "@/modules/payments/connect-webhook";
import { runReservationJobs } from "@/modules/reservations/reservation-jobs";
import { createContext } from "@/trpc/context";
import { appRouter } from "@/trpc/router";

import type { EnvBindings, RuntimeEnv } from "@/config/env/schema";

const TRPC_ENDPOINT = "/trpc";
const AUTH_PREFIX = "/api/auth";
const IMAGE_UPLOAD_PREFIX = "/api/images/upload/";
const LOCAL_MEDIA_PREFIX = "/media/";
const STRIPE_WEBHOOK_PATH = "/webhooks/stripe";

async function handleRequest({
  request,
  env,
  executionCtx,
}: {
  request: Request;
  env: RuntimeEnv;
  executionCtx: ExecutionContext;
}): Promise<Response> {
  if (request.method === "OPTIONS") {
    return createOptionsResponse(request, env);
  }

  const url = new URL(request.url);

  if (url.pathname === "/health") {
    return jsonResponse({ status: "ok" });
  }

  if (url.pathname === "/webhooks/stripe-connect" && request.method === "POST")
    return connectWebhook({ request, env, db: createDb(env.DB) });
  if (url.pathname === STRIPE_WEBHOOK_PATH && request.method === "POST") {
    return handleStripeWebhook({ request, env, db: createDb(env.DB) });
  }

  if (url.pathname.startsWith(IMAGE_UPLOAD_PREFIX) && request.method === "PUT") {
    const uploadId = url.pathname.slice(IMAGE_UPLOAD_PREFIX.length);
    return handleImageUpload({ request, env, db: createDb(env.DB), uploadId });
  }

  if (env.NODE_ENV !== "production" && url.pathname.startsWith(LOCAL_MEDIA_PREFIX) && request.method === "GET") {
    return handleLocalMediaRequest({ env, pathname: url.pathname });
  }

  if (url.pathname.startsWith(AUTH_PREFIX)) {
    const auth = createAuth({ db: createDb(env.DB), env });

    return auth.handler(request);
  }

  if (url.pathname.startsWith(TRPC_ENDPOINT)) {
    return fetchRequestHandler({
      endpoint: TRPC_ENDPOINT,
      req: request,
      router: appRouter,
      createContext: ({ resHeaders }) => createContext({ env, request, resHeaders, executionCtx }),
      // Reviews are rate-limited per visitor; a batched response containing them must never be cached.
      responseMeta: ({ info }) =>
        info?.calls.some((call) => call.path === "menu.googleReviews")
          ? { headers: { "Cache-Control": "no-store" } }
          : {},
      onError: ({ error, path, type }) => {
        // Expected 4xx-class TRPCErrors (UNAUTHORIZED, NOT_FOUND…) are not incidents.
        if (error.code === "INTERNAL_SERVER_ERROR") {
          captureException(error.cause ?? error, {
            trpcPath: path ?? "unknown",
            trpcType: type,
          });
        }
      },
    });
  }

  return jsonResponse({ error: "No encontrado" }, { status: 404 });
}

async function runJob(module: string, job: () => Promise<unknown>): Promise<void> {
  try {
    await job();
  } catch (error) {
    captureException(error, { module });
  }
}

export default {
  // eslint-disable-next-line max-params -- Cloudflare fetch handler contract.
  async fetch(request: Request, rawEnv: EnvBindings, executionCtx: ExecutionContext): Promise<Response> {
    const env = parseEnv(rawEnv);
    const response = await handleRequest({ request, env, executionCtx });

    return applyCorsHeaders({ env, request, response });
  },
  // eslint-disable-next-line max-params -- Cloudflare ScheduledHandler contract.
  scheduled(controller: ScheduledController, rawEnv: EnvBindings, ctx: ExecutionContext): void {
    // Cron diario de producción: Analytics Engine → D1 y digest quincenal; recordatorios y fin de demos y planes manuales.
    const env = parseEnv(rawEnv);
    if (controller.cron === "45 4 * * *") {
      ctx.waitUntil(runJob("analytics-cron", () => runAnalyticsDailyJob(rawEnv)));
      ctx.waitUntil(runJob("manual-subscriptions", () => runManualSubscriptionJobs(env)));
    } else {
      ctx.waitUntil(runJob("notifications-maintenance", () => runNotificationMaintenance(env)));
      ctx.waitUntil(runJob("reservation-jobs", () => runReservationJobs(env)));
      ctx.waitUntil(runJob("ordering", () => runOrderingJobs(env)));
    }
  },
  async queue(batch: MessageBatch, rawEnv: EnvBindings): Promise<void> {
    if (batch.queue.startsWith("qmenut-notifications")) {
      await consumePushMessages(batch, parseEnv(rawEnv));
    }
  },
};
