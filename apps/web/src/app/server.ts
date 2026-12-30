// Must run before React, its JSX runtime, or anything that imports @qmenut/ui components.
import "@lit-labs/ssr-react/enable-lit-ssr.js";

import handler from "@tanstack/react-start/server-entry";

import { MENU_EVENTS_PATH } from "~/lib/analytics";
import { getEnvString, isDevelopmentMenuHost } from "~/lib/env";
import { serveWithEdgeCache } from "~/server/edge-cache";
import { recordMenuEvent } from "~/server/menu-events";
import { isLocalDevelopmentHost } from "~/server/tenant-host";

const LOCAL_API_ORIGIN = "http://localhost:8787";
const NO_INDEX_ROBOTS_HEADER = "noindex, nofollow";
// No includeSubDomains: a tenant's other subdomains are not ours to pin to HTTPS.
const HSTS_HEADER = "max-age=31536000";

function resolveApiProxyUrl(request: Request): URL {
  const configuredOrigin = getEnvString("VITE_API_BASE_URL") ?? LOCAL_API_ORIGIN;
  const requestUrl = new URL(request.url);

  return new URL(requestUrl.pathname + requestUrl.search, configuredOrigin);
}

function proxyTrpcRequest(request: Request, env: Cloudflare.Env): Promise<Response> {
  if (env.API_WORKER) {
    return env.API_WORKER.fetch(request);
  }

  return fetch(new Request(resolveApiProxyUrl(request), request));
}

function applyRobotsPolicy(response: Response, allowIndexing: boolean): Response {
  if (allowIndexing) {
    return response;
  }

  const headers = new Headers(response.headers);
  headers.set("X-Robots-Tag", NO_INDEX_ROBOTS_HEADER);

  return new Response(response.body, {
    headers,
    status: response.status,
    statusText: response.statusText,
  });
}

export default {
  // eslint-disable-next-line max-params -- Cloudflare's ExportedHandler takes request, env and execution context.
  async fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    // Tenant dev/E2E hosts are `*.localhost` over plain HTTP.
    const isLocal = url.hostname.endsWith(".localhost") || isLocalDevelopmentHost(url.hostname);
    const allowIndexing = env.ALLOW_INDEXING === "true" && !isDevelopmentMenuHost(url.hostname);

    if (url.protocol === "http:" && !isLocal) {
      url.protocol = "https:";
      return Response.redirect(url.href, 301);
    }

    if (url.pathname.startsWith("/trpc")) {
      return applyRobotsPolicy(await proxyTrpcRequest(request, env), allowIndexing);
    }

    if (url.pathname === MENU_EVENTS_PATH) return recordMenuEvent(request, env.MENU_EVENTS);

    const response = await serveWithEdgeCache({
      ctx,
      request,
      render: () => handler.fetch(request),
    });

    // serveWithEdgeCache always hands back a fresh Response, so its headers are mutable.
    if (!isLocal) response.headers.set("Strict-Transport-Security", HSTS_HEADER);

    if (response.status >= 500) {
      console.error(new Error(`SSR responded ${response.status} at ${url.pathname}`), {
        host: request.headers.get("host") ?? "unknown",
      });
    }

    return applyRobotsPolicy(response, allowIndexing);
  },
};
