import {
  resolvePublicTenantTheme,
  resolveQmDesign,
  resolveTenantThemeConfig,
} from "@qmenut/ui/theme/tenant-theme-config";
import { createServerFn } from "@tanstack/react-start";

import { isDevelopmentMenuHost } from "~/lib/env";

import type { QmTenantThemeConfig } from "@qmenut/ui/theme/tenant-theme-config";
import type { TenantContext } from "~/shared/tenant/tenant-context";

export type { TenantContext };

const clientTenantContextCache: { promise?: Promise<TenantContext> } = {};

async function readTenantThemeFromKv(host: string): Promise<unknown> {
  if (!host || !import.meta.env.SSR) {
    return null;
  }

  // Client-reachable modules must guard this dynamic runtime import with import.meta.env.SSR.
  const { env } = await import("cloudflare:workers");

  return (await env.TENANT_THEME?.get(host, "json")) ?? null;
}

export async function readTenantTheme(
  host: string,
  fallbackTemplate?: QmTenantThemeConfig["template"],
): Promise<QmTenantThemeConfig> {
  const raw = await readTenantThemeFromKv(host);

  return resolvePublicTenantTheme(resolveTenantThemeConfig(raw, fallbackTemplate));
}

export const getTenantContext = createServerFn({ method: "GET" }).handler(async (): Promise<TenantContext> => {
  const { DEV_DEFAULT_TENANT_HOST, DEV_DEFAULT_TENANT_TEMPLATE, resolveSsrTenantHost } = await import("./tenant-host");
  const cloudflareWorkers = import.meta.env.SSR ? await import("cloudflare:workers") : undefined;
  const workerEnv = cloudflareWorkers?.env;
  const host = resolveSsrTenantHost();
  const fallbackTemplate =
    import.meta.env.DEV && host === DEV_DEFAULT_TENANT_HOST ? DEV_DEFAULT_TENANT_TEMPLATE : undefined;

  const theme = await readTenantTheme(host, fallbackTemplate);
  const { FONT_CSS_TEXT } = await import("~/shared/fonts/font-css-server");
  const { heading, body, mono } = resolveQmDesign(theme).fonts;
  const parsedPollMs = Number(workerEnv?.LOYALTY_POLL_MS);
  const loyaltyPollMs = Number.isFinite(parsedPollMs) && parsedPollMs > 0 ? parsedPollMs : undefined;

  return {
    allowIndexing: workerEnv?.ALLOW_INDEXING === "true" && !isDevelopmentMenuHost(host),
    host,
    loyaltyPollMs,
    templatePreview: import.meta.env.DEV || workerEnv?.TEMPLATE_PREVIEW === "true",
    theme,
    fontStyles: [...new Set([heading, body, mono ?? body])].map((fontId) => ({
      children: FONT_CSS_TEXT[fontId],
      id: `qm-font-${fontId}`,
      type: "text/css" as const,
    })),
  };
});

/** Reuses immutable tenant configuration for client navigations, never across SSR requests. */
export function getCachedTenantContext(): Promise<TenantContext> {
  if (typeof window === "undefined") {
    return getTenantContext();
  }

  clientTenantContextCache.promise ??= getTenantContext();

  return clientTenantContextCache.promise;
}
