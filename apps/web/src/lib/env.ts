export function getEnvString(key: string): string | undefined {
  const value = (import.meta.env as Record<string, unknown>)[key];

  if (typeof value !== "string") {
    return undefined;
  }

  return value.trim() || undefined;
}

export function isLocalMenuHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname.endsWith(".localhost");
}

/** Demo restaurants live under `*.dev.qmenut.app`, in production too: search engines must never index them. */
export function isDevelopmentMenuHost(hostname: string): boolean {
  return hostname === "dev.qmenut.app" || hostname.endsWith(".dev.qmenut.app");
}
