import { resolveTenantThemeConfig } from "@qmenut/ui/theme/tenant-theme-config";

import type { RuntimeEnv } from "../../config/env/schema";
import type { QmTenantThemeConfig } from "@qmenut/ui/theme/tenant-theme-config";

type TenantThemeInput = Partial<QmTenantThemeConfig> & Pick<QmTenantThemeConfig, "template">;

// Legacy KV key retained to avoid migrating every tenant's existing version entry.
function publicContentVersionKey(host: string): string {
  return `menuVersion:${host}`;
}

export async function getTheme(env: RuntimeEnv, host: string): Promise<QmTenantThemeConfig | null> {
  const theme = await env.TENANT_THEME.get(host, "json");

  // Reads are normalized without mutating KV; legacy full-preset entries are rewritten on the next save.
  return theme === null ? null : resolveTenantThemeConfig(theme);
}

interface PutThemeInput {
  config: TenantThemeInput;
  env: RuntimeEnv;
  host: string;
}

export async function putTheme({ config, env, host }: PutThemeInput): Promise<void> {
  // Stores only the tenant's choices: preset fields always come from the current `TEMPLATES`.
  const { template, primary, secondary, tagline, showMenuPhotos, showDishPhoto, headingFont, bodyFont, plan } =
    resolveTenantThemeConfig(config);
  const choices = { template, primary, secondary, tagline, showMenuPhotos, showDishPhoto, headingFont, bodyFont, plan };
  await env.TENANT_THEME.put(host, JSON.stringify(choices));
}

/** A "something changed" signal for the web edge cache, so the value is always a fresh timestamp. */
export async function bumpPublicContentVersion(env: RuntimeEnv, host: string): Promise<void> {
  await env.TENANT_THEME.put(publicContentVersionKey(host), Date.now().toString());
}
