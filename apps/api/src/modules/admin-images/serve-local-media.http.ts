import type { RuntimeEnv } from "../../config/env/schema";

const MEDIA_PREFIX = "/media/";
const DEFAULT_CACHE_CONTROL = "public, max-age=31536000, immutable";

/** Serves local R2 objects in dev/E2E; production serves R2 directly via the media custom domain. */
export async function handleLocalMediaRequest({
  env,
  pathname,
}: {
  env: RuntimeEnv;
  pathname: string;
}): Promise<Response> {
  const key = pathname.slice(MEDIA_PREFIX.length);
  if (!key || key.includes("..")) {
    return new Response("Not found", { status: 404 });
  }

  const object = await env.MEDIA_BUCKET.get(key);
  if (!object) {
    return new Response("Not found", { status: 404 });
  }

  return new Response(object.body, {
    headers: {
      "cache-control": object.httpMetadata?.cacheControl ?? DEFAULT_CACHE_CONTROL,
      "content-type": object.httpMetadata?.contentType ?? "application/octet-stream",
    },
  });
}
