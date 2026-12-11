/**
 * Curated catalog of the font families QMenut self-hosts (see `packages/ui/src/fonts/`). A
 * tenant may pick a `headingFont` and/or a `bodyFont` by catalog id; anything not chosen falls
 * back to the preset's fonts (see `theme/apply-theme.ts`).
 *
 * Keep this list in sync with the vendored family CSS files in `packages/ui/src/fonts/`: every
 * catalog `stack` must have its faces loaded there, and each entry's `weights` must match the
 * weights declared there (so callers never request a weight that renders as faux-bold).
 */
export const QM_FONT_IDS = [
  "cormorant-garamond",
  "playfair-display",
  "yeseva-one",
  "anton",
  "bebas-neue",
  "quicksand",
  "jost",
  "spectral",
  "work-sans",
  "barlow",
  "nunito-sans",
  "dm-sans",
  "roboto",
  "geist",
  "geist-mono",
] as const;

export type QmFontId = (typeof QM_FONT_IDS)[number];

/** Which slot a family is suited for. `both` is valid for either heading or body; `template`
 *  families load only for the template that names them and are never offered in pickers. */
export type QmFontRole = "heading" | "body" | "both" | "template";

export interface QmFontCatalogEntry {
  id: QmFontId;
  /** Human label for pickers. */
  label: string;
  /** CSS `font-family` stack, matching the preset string format (quoted family + fallback). */
  stack: string;
  role: QmFontRole;
  /** Weights available as self-hosted faces — the guardrail against faux-bold on single-weight
   *  display faces (Anton, Bebas Neue, Yeseva One ship 400 only). */
  weights: number[];
  /** Heading-face metrics (heading-capable families only): `--qm-hw`, numeral weight, the text scale
   *  that evens out x-heights, and the dish-modal title's leading/tracking (em). */
  display?: QmDisplayMetrics;
}

export interface QmDisplayMetrics {
  weight: number;
  numWeight: number;
  scale: number;
  leading: number;
  tracking: number;
}

export const QM_FONT_CATALOG: Record<QmFontId, QmFontCatalogEntry> = {
  "cormorant-garamond": {
    id: "cormorant-garamond",
    label: "Cormorant Garamond",
    stack: "'Cormorant Garamond',serif",
    role: "heading",
    weights: [500, 600, 700],
    display: { weight: 600, numWeight: 500, scale: 0.96, leading: 0.98, tracking: -0.025 },
  },
  "playfair-display": {
    id: "playfair-display",
    label: "Playfair Display",
    stack: "'Playfair Display',serif",
    role: "heading",
    weights: [500, 600, 700],
    display: { weight: 600, numWeight: 600, scale: 0.98, leading: 1, tracking: -0.02 },
  },
  "yeseva-one": {
    id: "yeseva-one",
    label: "Yeseva One",
    stack: "'Yeseva One',serif",
    role: "heading",
    weights: [400],
    display: { weight: 400, numWeight: 400, scale: 0.95, leading: 1.02, tracking: -0.015 },
  },
  anton: {
    id: "anton",
    label: "Anton",
    stack: "'Anton',sans-serif",
    role: "heading",
    weights: [400],
    display: { weight: 400, numWeight: 400, scale: 1, leading: 0.92, tracking: 0 },
  },
  "bebas-neue": {
    id: "bebas-neue",
    label: "Bebas Neue",
    stack: "'Bebas Neue',sans-serif",
    role: "heading",
    weights: [400],
    display: { weight: 400, numWeight: 400, scale: 1.12, leading: 0.95, tracking: 0.025 },
  },
  quicksand: {
    id: "quicksand",
    label: "Quicksand",
    stack: "'Quicksand',sans-serif",
    role: "both",
    weights: [500, 600, 700],
    display: { weight: 700, numWeight: 700, scale: 0.97, leading: 1.02, tracking: -0.02 },
  },
  jost: {
    id: "jost",
    label: "Jost",
    stack: "'Jost',sans-serif",
    role: "both",
    weights: [400, 500, 600],
    display: { weight: 600, numWeight: 600, scale: 1, leading: 1.05, tracking: -0.02 },
  },
  spectral: {
    id: "spectral",
    label: "Spectral",
    stack: "'Spectral',serif",
    role: "both",
    weights: [400, 500, 600, 700],
    display: { weight: 600, numWeight: 600, scale: 0.98, leading: 1.05, tracking: -0.015 },
  },
  "work-sans": {
    id: "work-sans",
    label: "Work Sans",
    stack: "'Work Sans',sans-serif",
    role: "both",
    weights: [400, 500, 600, 700],
    display: { weight: 600, numWeight: 600, scale: 1, leading: 1.05, tracking: -0.02 },
  },
  barlow: {
    id: "barlow",
    label: "Barlow",
    stack: "'Barlow',sans-serif",
    role: "both",
    weights: [400, 500, 600, 700, 800],
    display: { weight: 700, numWeight: 700, scale: 1, leading: 1, tracking: -0.01 },
  },
  "nunito-sans": {
    id: "nunito-sans",
    label: "Nunito Sans",
    stack: "'Nunito Sans',sans-serif",
    role: "body",
    weights: [400, 600, 700, 800],
  },
  "dm-sans": {
    id: "dm-sans",
    label: "DM Sans",
    stack: "'DM Sans',sans-serif",
    role: "body",
    weights: [400, 500, 700],
  },
  roboto: {
    id: "roboto",
    label: "Roboto",
    stack: "'Roboto',sans-serif",
    role: "both",
    weights: [400, 500, 700],
    display: { weight: 500, numWeight: 500, scale: 1, leading: 1.15, tracking: -0.01 },
  },
  geist: {
    id: "geist",
    label: "Geist",
    stack: "'Geist',sans-serif",
    role: "template",
    weights: [400, 500, 600],
    display: { weight: 500, numWeight: 400, scale: 1, leading: 1.2, tracking: -0.02 },
  },
  "geist-mono": {
    id: "geist-mono",
    label: "Geist Mono",
    stack: "'Geist Mono',monospace",
    role: "template",
    weights: [400, 500],
  },
};

function isFontId(value: unknown): value is QmFontId {
  return typeof value === "string" && Object.hasOwn(QM_FONT_CATALOG, value);
}

/** Resolves a catalog id to its CSS `font-family` stack, or `undefined` if not a known id. */
export function getFontStack(id: unknown): string | undefined {
  return isFontId(id) ? QM_FONT_CATALOG[id].stack : undefined;
}

/** True if `value` is a catalog id usable in the heading slot (`heading` or `both`). */
export function isHeadingFontId(value: unknown): value is QmFontId {
  return isFontId(value) && ["heading", "both"].includes(QM_FONT_CATALOG[value].role);
}

/** True if `value` is a catalog id usable in the body slot (`body` or `both`). */
export function isBodyFontId(value: unknown): value is QmFontId {
  return isFontId(value) && ["body", "both"].includes(QM_FONT_CATALOG[value].role);
}
