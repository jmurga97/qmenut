export function getEnvString(key: string): string | undefined {
  const value = (import.meta.env as Record<string, unknown>)[key];

  if (typeof value !== "string") {
    return undefined;
  }

  return value.trim() || undefined;
}

/** Local dev and the development Worker (`VITE_TEMPLATE_PREVIEW`, set by `scripts/deploy.ts`) preview every preset. */
export const TEMPLATE_PREVIEW = import.meta.env.DEV || import.meta.env.VITE_TEMPLATE_PREVIEW === "true";
