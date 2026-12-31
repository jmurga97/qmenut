import type { PublicImageVariant } from "../models/image";

const LEGACY_MEDIA_ORIGIN = "https://media.qmenut.app";
const TRANSFORM_PREFIX = "/cdn-cgi/image/";
const RESPONSIVE_WIDTHS = [160, 430, 860] as const;

interface TransformTarget {
  key: string;
  origin: string;
}

function allowedOrigins(mediaPublicUrl?: string): Set<string> {
  const origins = new Set<string>([LEGACY_MEDIA_ORIGIN]);
  if (!mediaPublicUrl) return origins;
  try {
    const parsed = new URL(mediaPublicUrl);
    if (parsed.protocol === "https:") origins.add(parsed.origin);
  } catch {
    return origins;
  }
  return origins;
}

function resolveTransformTarget({
  canonicalUrl,
  mediaPublicUrl,
}: {
  canonicalUrl: string;
  mediaPublicUrl?: string;
}): TransformTarget | null {
  try {
    const parsed = new URL(canonicalUrl);
    if (parsed.protocol !== "https:") return null;
    if (!allowedOrigins(mediaPublicUrl).has(parsed.origin)) return null;
    if (parsed.pathname.startsWith(TRANSFORM_PREFIX)) return null;
    const key = parsed.pathname.replace(/^\/+/, "");
    return key ? { key, origin: parsed.origin } : null;
  } catch {
    return null;
  }
}

export function buildCloudflareImageUrl({
  canonicalUrl,
  mediaPublicUrl,
  options,
}: {
  canonicalUrl: string;
  mediaPublicUrl?: string;
  options: string;
}): string | null {
  const target = resolveTransformTarget({ canonicalUrl, mediaPublicUrl });
  if (!target) return null;
  return `${target.origin}${TRANSFORM_PREFIX}${options}/${target.key}`;
}

export function buildResponsiveImageVariants({
  canonicalUrl,
  mediaPublicUrl,
}: {
  canonicalUrl: string;
  mediaPublicUrl?: string;
}): PublicImageVariant[] | undefined {
  const target = resolveTransformTarget({ canonicalUrl, mediaPublicUrl });
  if (!target) return undefined;
  return RESPONSIVE_WIDTHS.map((width) => ({
    url: `${target.origin}${TRANSFORM_PREFIX}width=${width},fit=scale-down,format=auto,quality=80/${target.key}`,
    width,
  }));
}

export function buildFaviconImageUrl({
  logoUrl,
  mediaPublicUrl,
}: {
  logoUrl: string | null;
  mediaPublicUrl?: string;
}): string | null {
  if (!logoUrl) return null;
  return (
    buildCloudflareImageUrl({
      canonicalUrl: logoUrl,
      mediaPublicUrl,
      options: "width=48,height=48,fit=cover,format=auto",
    }) ?? logoUrl
  );
}
