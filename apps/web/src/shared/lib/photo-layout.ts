import { getQmPhotoMetrics } from "@qmenut/ui/theme/apply-theme";

import type { QmDesign } from "@qmenut/ui/theme/tenant-theme-config";

export const HERO_PHOTO_LAYOUT = { cssWidth: 430, sizes: "(min-width: 431px) 430px, 100vw" };
export const FALLBACK_HERO_PHOTO_URL = "https://picsum.photos/seed/qmenut-branch/800/600";

/** Rendered photo widths per variant, for responsive `sizes`. */
export function getPhotoLayout(design: QmDesign) {
  const { shellPadX, thumb } = getQmPhotoMetrics(design.knobs);
  const contentWidth = 430 - 2 * shellPadX;
  const tileWidth = Math.ceil(contentWidth / 2);

  return {
    featured:
      design.variants.featured === "stack"
        ? { cssWidth: contentWidth, sizes: `(min-width: 431px) ${contentWidth}px, calc(100vw - ${2 * shellPadX}px)` }
        : { cssWidth: 94, sizes: "94px" },
    thumbnail:
      design.variants.dishes === "grid"
        ? { cssWidth: tileWidth, sizes: `(min-width: 431px) ${tileWidth}px, calc(50vw - ${shellPadX}px)` }
        : { cssWidth: thumb, sizes: `${thumb}px` },
  };
}
