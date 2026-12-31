import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

interface WranglerProductionConfig {
  d1_databases?: Array<{ binding?: string; database_id?: string; database_name?: string }>;
  kv_namespaces?: Array<{ binding?: string; id?: string }>;
  name?: string;
  r2_buckets?: Array<{ binding?: string; bucket_name?: string }>;
  vars?: Record<string, string>;
}

interface WranglerConfigFile {
  env?: { production?: WranglerProductionConfig };
}

const PLACEHOLDER_ID = /^0{20,}$/;
const PLACEHOLDER_PRICE = /price_[a-z_]*replace_me/i;

const rootDirectory = resolve(import.meta.dir, "..");

async function readProductionConfig(app: "api" | "web"): Promise<WranglerProductionConfig> {
  const path = join(rootDirectory, "apps", app, "wrangler.jsonc");
  const parsed = Bun.JSONC.parse(await readFile(path, "utf8")) as WranglerConfigFile;
  const production = parsed.env?.production;
  if (!production) throw new Error(`Falta env.production en apps/${app}/wrangler.jsonc`);
  return production;
}

const [api, web] = await Promise.all([readProductionConfig("api"), readProductionConfig("web")]);
const errors: string[] = [];

const apiVars = api.vars ?? {};
for (const [key, value] of Object.entries(apiVars)) {
  if (PLACEHOLDER_PRICE.test(value)) {
    errors.push(`apps/api/wrangler.jsonc todavía contiene un placeholder de Stripe en ${key}`);
  }
}

if (apiVars.DEV_FIXED_OTP?.toLowerCase() === "true") {
  errors.push("apps/api/wrangler.jsonc no puede habilitar DEV_FIXED_OTP en production");
}

if (!apiVars.BETTER_AUTH_URL?.startsWith("https://")) {
  errors.push("apps/api/wrangler.jsonc debe definir BETTER_AUTH_URL con https:// en production");
}

if (!apiVars.MEDIA_PUBLIC_URL?.startsWith("https://")) {
  errors.push("apps/api/wrangler.jsonc debe definir MEDIA_PUBLIC_URL con https:// en production");
}

const apiDb = api.d1_databases?.find((entry) => entry.binding === "DB");
if (!apiDb?.database_id || PLACEHOLDER_ID.test(apiDb.database_id)) {
  errors.push("apps/api/wrangler.jsonc todavía contiene un database_id placeholder para DB");
}

const apiKv = api.kv_namespaces?.find((entry) => entry.binding === "TENANT_THEME");
const webKv = web.kv_namespaces?.find((entry) => entry.binding === "TENANT_THEME");
if (!apiKv?.id || PLACEHOLDER_ID.test(apiKv.id)) {
  errors.push("apps/api/wrangler.jsonc todavía contiene un KV id placeholder para TENANT_THEME");
}
if (!webKv?.id || PLACEHOLDER_ID.test(webKv.id)) {
  errors.push("apps/web/wrangler.jsonc todavía contiene un KV id placeholder para TENANT_THEME");
}
if (apiKv?.id && webKv?.id && apiKv.id !== webKv.id) {
  errors.push("TENANT_THEME id en apps/web/wrangler.jsonc no coincide con apps/api/wrangler.jsonc");
}

const mediaBucket = api.r2_buckets?.find((entry) => entry.binding === "MEDIA_BUCKET");
if (!mediaBucket?.bucket_name) {
  errors.push("apps/api/wrangler.jsonc debe declarar el bucket R2 MEDIA_BUCKET en production");
}

if (errors.length > 0) {
  console.error(`✗ Preflight production falló:\n- ${errors.join("\n- ")}`);
  process.exit(1);
}

console.log(
  `✓ Preflight production: ${api.name ?? "qmenut-api"}, ${web.name ?? "qmenut-web"}, ${apiDb?.database_name ?? "DB"}`,
);
