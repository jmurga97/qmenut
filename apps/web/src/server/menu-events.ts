import { MENU_EVENTS } from "~/lib/analytics";
import { isDevelopmentMenuHost } from "~/lib/env";
import { resolveRequestTenantHost } from "~/server/tenant-host";

const MAX_BODY_LENGTH = 1024;
const FIELD_PATTERN = /^[\w:.-]{0,128}$/;

/** The data point's blobs, in the order `track` sends them; null when it isn't one of our events. */
export function parseMenuEvent(body: string): string[] | null {
  if (body.length > MAX_BODY_LENGTH) return null;

  try {
    const blobs: unknown = JSON.parse(body);
    const valid =
      Array.isArray(blobs) &&
      blobs.length === 5 &&
      blobs.every((blob): blob is string => typeof blob === "string" && FIELD_PATTERN.test(blob));

    return valid && MENU_EVENTS.some((name) => name === blobs[0]) ? blobs : null;
  } catch {
    return null;
  }
}

/** Writes one anonymous menu event to Workers Analytics Engine. The tenant is the host, never the body. */
export async function recordMenuEvent(request: Request, dataset: AnalyticsEngineDataset | undefined) {
  if (request.method !== "POST") return new Response(null, { status: 405 });

  const blobs = parseMenuEvent(await request.text());
  if (!blobs) return new Response(null, { status: 400 });

  const host = resolveRequestTenantHost(request);
  if (isDevelopmentMenuHost(host)) return new Response(null, { status: 204 });

  dataset?.writeDataPoint({ indexes: [host.slice(0, 96)], blobs });
  return new Response(null, { status: 204 });
}
