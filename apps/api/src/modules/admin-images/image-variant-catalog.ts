import { isQmenutMediaUrl, isQmenutMediaVariantUrl } from "./media-url";

import type { VerifiedImageManifest } from "./image-worker.client";
import type { ImageVariantCatalogEntry } from "@qmenut/db/repositories/image-variants.repository";

/** Converts the worker's immutable manifest into the public lookup rows used by menu queries. */
function buildManifestEntries(manifest: VerifiedImageManifest): ImageVariantCatalogEntry[] {
  const main = manifest.variants.main;

  if (!main?.publicUrl || !isQmenutMediaUrl(main.publicUrl)) {
    return [];
  }

  const canonicalUrl = main.publicUrl;

  return Object.values(manifest.variants).flatMap(({ contentType, height, publicUrl, width }) =>
    publicUrl && isQmenutMediaVariantUrl(publicUrl) && width > 0 && height > 0
      ? [{ canonicalUrl, format: contentType, height, url: publicUrl, width }]
      : [],
  );
}

export function buildImageVariantCatalogEntries(manifests: VerifiedImageManifest[]): ImageVariantCatalogEntry[] {
  const entries = new Map<string, ImageVariantCatalogEntry>();
  const manifestEntries = manifests.flatMap((manifest) => buildManifestEntries(manifest));

  for (const entry of manifestEntries) {
    entries.set(`${entry.canonicalUrl}:${entry.width}:${entry.format}`, entry);
  }

  return entries.values().toArray();
}
