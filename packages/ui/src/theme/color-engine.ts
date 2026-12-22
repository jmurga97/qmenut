import { converter, interpolate, wcagContrast } from "culori";

import type { QmKnobs } from "./presets";

export interface QmColorMix {
  from: string;
  percent: number;
  to: string;
}

/** Percentages mixed via `color-mix(in oklab, ...)` when deriving the color group. */
interface QmToneMix {
  bgMix: number;
  inkMix: number;
  hairMix: number;
  tintMix: number;
  mutedMix: number;
}

/** The `paper` knob: the stock the menu is printed on and how much the brand tints it. */
/** `card` (default white) is the surface for cards and the nav bar. */
const PAPERS: Record<QmKnobs["paper"], { paper: string; tone: QmToneMix; card?: string }> = {
  bright: { paper: "#FFFDF8", tone: { bgMix: 3, inkMix: 30, hairMix: 13, tintMix: 22, mutedMix: 50 } },
  ivory: { paper: "#FAF8F3", tone: { bgMix: 4, inkMix: 16, hairMix: 14, tintMix: 14, mutedMix: 44 } },
  linen: { paper: "#F6F0E8", tone: { bgMix: 8, inkMix: 24, hairMix: 16, tintMix: 18, mutedMix: 48 } },
  parchment: { paper: "#F7EEE0", tone: { bgMix: 7, inkMix: 26, hairMix: 18, tintMix: 20, mutedMix: 46 } },
  // Yellowed paper; a low bgMix keeps a red primary from turning it pink.
  aged: {
    paper: "#F4E8CB",
    card: "#FBF5E6",
    tone: { bgMix: 2, inkMix: 28, hairMix: 20, tintMix: 18, mutedMix: 46 },
  },
  kraft: { paper: "#EFE5D4", tone: { bgMix: 8, inkMix: 30, hairMix: 20, tintMix: 20, mutedMix: 46 } },
  mist: { paper: "#F5F5F5", tone: { bgMix: 0, inkMix: 16, hairMix: 8, tintMix: 11, mutedMix: 61 } },
};

/** The page's base paper color (web manifest `background_color`). */
export function getPaperColor(paper: QmKnobs["paper"]): string {
  return PAPERS[paper].paper;
}

/** The `color` knob: OKLCH chroma cap on the tenant's brand colors. `null` = no clamp. */
const CHROMA_CAPS: Record<QmKnobs["color"], number | null> = {
  muted: 0.055,
  soft: 0.09,
  rich: 0.13,
  vivid: null,
};

export interface QmColorInput {
  /** Tenant's first brand color. Falls back to a neutral dark if omitted. */
  primary?: string;
  /** Tenant's second brand color. Falls back to a neutral sage if omitted. */
  secondary?: string;
  paper: QmKnobs["paper"];
  color: QmKnobs["color"];
}

export interface QmDerivedColors {
  primary: string;
  secondary: string;
  paper: string;
  bg: string;
  card: string;
  ink: string;
  muted: string;
  hairline: string;
  tint: string;
  emph: string;
  emphInk: string;
  price: string;
  /** Structural accent = the tenant's primary. Numbers, rules, nav/hero accents draw on this. */
  accent: string;
  /** Legible primary for small structural text (numerals) — mixed toward ink so a vivid brand
   *  color pops while a near-neutral primary reads as tasteful ink. */
  accentInk: string;
  onPrimary: string;
  /** Fill of primary buttons: the primary, darkened toward ink only when it would read as disabled on the page. */
  cta: string;
  onCta: string;
  /** Secondary text on a primary fill (inactive solid-nav labels), held at WCAG AA. */
  onPrimaryMuted: string;
  onSecondary: string;
}

const DEFAULT_PRIMARY = "#26201B";
const DEFAULT_SECONDARY = "#7E8C5A";
const DARK_INK = "#16110D";
const WHITE = "#FFFFFF";
/** `--qm-emph-ink` mix percent of secondary over ink. */
const EMPH_INK_MIX = 65;

const toOklch = converter("oklch");

/** Builds a `color-mix(in oklab, ...)` CSS string — used across the whole theme engine. */
export function mix({ from, percent, to }: QmColorMix): string {
  return `color-mix(in oklab, ${from} ${percent}%, ${to})`;
}

/** Clamps a tenant hex color's OKLCH chroma to `cap` and re-serializes as `oklch(...)`. */
function clampChroma(hex: string, cap: number | null): string {
  const parsed = toOklch(hex);
  if (!parsed) return hex;
  const chroma = cap === null ? parsed.c : Math.min(parsed.c, cap);
  const hue = parsed.h ?? 0;
  return `oklch(${parsed.l.toFixed(4)} ${chroma.toFixed(4)} ${hue.toFixed(2)})`;
}

/** Picks whichever of white or dark ink reads better on `color`. */
function onColor(color: Paint): string {
  return wcagContrast(WHITE, color) >= wcagContrast(DARK_INK, color) ? WHITE : DARK_INK;
}

type Paint = Parameters<typeof wcagContrast>[0];
/** WCAG non-text contrast (3:1): a paler button fill reads as disabled. */
const FILL = 3;
/** OKLCH chroma below which a color reads as grey (the `soft` knob caps at 0.09). */
const GREYISH = 0.1;
/** WCAG AA (4.5) plus a margin for the 8-bit rounding browsers apply after mixing. */
const AA = 4.6;
interface PaintMix {
  from: Paint;
  percent: number;
  to: Paint;
}
const blend = ({ from, percent, to }: PaintMix) => interpolate([to, from], "oklab")(percent / 100);

/** Moves a mix percent by `step` until the blend reaches WCAG AA on every `against` color.
 *  Returns `percent` itself when it already passes, so legible brands keep their exact tones. */
function legiblePercent(input: PaintMix & { step: 5 | -5; against: Paint[]; min?: number }): number {
  const { from, to, step, against, min = AA } = input;
  let percent = input.percent;
  while (percent > 0 && percent < 100 && against.some((bg) => wcagContrast(blend({ from, percent, to }), bg) < min)) {
    percent += step;
  }
  return percent;
}

/**
 * 2 tenant colors + the `paper` and `color` knobs → the full color group. Emits live
 * `color-mix()`/`oklch()` CSS strings instead of pre-resolving to hex, so the browser mixes and the
 * values cascade into shadow DOM. Small-text tokens are checked against WCAG AA here.
 */
export function deriveQmTheme(input: QmColorInput): QmDerivedColors {
  const { paper, tone, card = WHITE } = PAPERS[input.paper];
  const cap = CHROMA_CAPS[input.color];
  const primary = clampChroma(input.primary || DEFAULT_PRIMARY, cap);
  const secondary = clampChroma(input.secondary || DEFAULT_SECONDARY, cap);

  const bg = mix({ from: primary, percent: tone.bgMix, to: paper });
  const ink = mix({ from: primary, percent: tone.inkMix, to: DARK_INK });
  // Resolved twins of `bg`/`ink`, only to measure contrast; text sits on the page or on cards.
  const bgPaint = blend({ from: primary, percent: tone.bgMix, to: paper });
  const inkPaint = blend({ from: primary, percent: tone.inkMix, to: DARK_INK });
  const against = [bgPaint, card];
  const towardInk = (color: string) =>
    mix({
      from: color,
      percent: legiblePercent({ from: color, percent: EMPH_INK_MIX, to: inkPaint, step: -5, against }),
      to: ink,
    });
  const mutedPercent = legiblePercent({
    from: inkPaint,
    percent: Math.max(tone.mutedMix, 65),
    to: bgPaint,
    step: 5,
    against,
  });
  const emphInk = towardInk(secondary);
  const onPrimary = onColor(primary);
  // Only a pale *and* greyish fill reads as disabled; a vivid yellow button with dark text doesn't.
  // ponytail: chroma cut-off is a heuristic, tune GREYISH if a brand lands on the wrong side.
  const standsOut = (toOklch(primary)?.c ?? 0) >= GREYISH || against.every((bg) => wcagContrast(primary, bg) >= FILL);
  const ctaPercent = standsOut
    ? 100
    : legiblePercent({ from: primary, percent: 95, to: inkPaint, step: -5, against, min: FILL });
  const ctaPaint = blend({ from: primary, percent: ctaPercent, to: inkPaint });
  const onPrimaryPercent = legiblePercent({ from: onPrimary, percent: 72, to: primary, step: 5, against: [primary] });

  return {
    primary,
    secondary,
    paper,
    bg,
    card,
    ink,
    muted: mix({ from: ink, percent: mutedPercent, to: bg }),
    hairline: mix({ from: ink, percent: tone.hairMix, to: bg }),
    tint: mix({ from: secondary, percent: tone.tintMix, to: WHITE }),
    emph: secondary,
    emphInk,
    price: emphInk,
    accent: primary,
    accentInk: towardInk(primary),
    onPrimary,
    cta: ctaPercent === 100 ? primary : mix({ from: primary, percent: ctaPercent, to: ink }),
    onCta: onColor(ctaPaint),
    onPrimaryMuted: mix({ from: onPrimary, percent: onPrimaryPercent, to: primary }),
    onSecondary: onColor(secondary),
  };
}
