// The sign-up island calls the API directly (credentials included) so the session cookie lands on the API host,
// where the admin reads it. Baked at build time by scripts/deploy.ts.
export const API_URL: string =
  import.meta.env.PUBLIC_API_URL || (import.meta.env.DEV ? "http://localhost:8787" : "https://api.qmenut.app");
// A production build without the variable must not ship Cloudflare's always-pass test key: the API rejects its token.
export const TURNSTILE_SITE_KEY: string =
  import.meta.env.PUBLIC_TURNSTILE_SITE_KEY ||
  (import.meta.env.DEV ? "1x00000000000000000000AA" : "0x4AAAAAAF7JFM7N4u3p7XwL");

export const FOUNDER_PRICE = 39;

interface TrpcBody<T> {
  result?: { data: T };
  error?: { message?: string };
}

async function readBody<T>(response: Response): Promise<TrpcBody<T>> {
  // eslint-disable-next-line typescript/no-unsafe-type-assertion -- our own API; the callers name the shape
  return (await response.json()) as TrpcBody<T>;
}

/** Founder places left, or null when the API does not answer quickly (the promo then shows without a count). */
export async function getFounderSlotsLeft(): Promise<number | null> {
  try {
    const response = await fetch(`${API_URL}/trpc/signup.founders`, { signal: AbortSignal.timeout(1500) });
    const body = await readBody<{ left?: number } | undefined>(response);
    return body.result?.data?.left ?? null;
  } catch (error) {
    console.error("No se pudo leer el contador de founders", { error });
    return null;
  }
}

/** tRPC over plain fetch: one public router, no client library for one island. */
export async function callApi<T>({ path, input, query = false }: { path: string; input: unknown; query?: boolean }) {
  const encoded = encodeURIComponent(JSON.stringify(input));
  const response = query
    ? await fetch(`${API_URL}/trpc/${path}?input=${encoded}`, { credentials: "include" })
    : await fetch(`${API_URL}/trpc/${path}`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      });
  const body = await readBody<T>(response);
  if (!response.ok || !body.result) throw new Error(body.error?.message ?? "Algo falló. Inténtalo de nuevo.");
  return body.result.data;
}

/** Where an NFC/QR stand leads, counting the opening. Null when it is unassigned or the API does not answer. */
export async function openStand(code: number): Promise<string | null> {
  try {
    const response = await fetch(`${API_URL}/trpc/stands.open`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code }),
      signal: AbortSignal.timeout(5000),
    });
    const body = await readBody<string | null | undefined>(response);
    return body.result?.data ?? null;
  } catch (error) {
    console.error("No se pudo resolver el soporte", { code, error });
    return null;
  }
}
