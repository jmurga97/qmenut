import { converter } from "culori";

import { TEMPLATES } from "./presets";

import type { QmTemplateName } from "./presets";

export interface QmColorMix {
  from: string;
  percent: number;
  to: string;
}

export interface QmThemeConfig {
  template: QmTemplateName;
  /** Tenant's first brand color. Falls back to a neutral dark if omitted. */
  primary?: string;
  /** Tenant's second brand color. Falls back to a neutral sage if omitted. */
  secondary?: string;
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
  onSecondary: string;
}

const DEFAULT_PRIMARY = "#26201B";
const DEFAULT_SECONDARY = "#7E8C5A";
const DARK_INK = "#16110D";
const WHITE = "#FFFFFF";
const ON_COLOR_LIGHTNESS_THRESHOLD = 0.62;
/** `--qm-emph-ink` mix percent of secondary over ink — fixed, not template-tunable. */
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

/** Picks a readable on-color for a raw (unclamped) tenant color by OKLCH lightness. */
function onColor(hex: string): string {
  const parsed = toOklch(hex);
  return parsed && parsed.l > ON_COLOR_LIGHTNESS_THRESHOLD ? DARK_INK : WHITE;
}

/**
 * Governed derivation: a template + 2 tenant colors → the full color group. Mirrors the
 * reference `qmenut-theme.js` engine's `derive()` exactly, including its choice to emit live
 * `color-mix()`/`oklch()` CSS strings instead of pre-resolving to hex.
 */
export function deriveQmTheme(cfg: QmThemeConfig): QmDerivedColors {
  const { saturationCap: cap, paper, tone, fixedColors } = TEMPLATES[cfg.template];

  const rawPrimary = fixedColors?.primary ?? (cfg.primary || DEFAULT_PRIMARY);
  const rawSecondary = fixedColors?.secondary ?? (cfg.secondary || DEFAULT_SECONDARY);
  const primary = clampChroma(rawPrimary, cap);
  const secondary = clampChroma(rawSecondary, cap);

  const bg = mix({ from: primary, percent: tone.bgMix, to: paper });
  const ink = mix({ from: primary, percent: tone.inkMix, to: DARK_INK });
  const emphInk = mix({ from: secondary, percent: EMPH_INK_MIX, to: ink });

  return {
    primary,
    secondary,
    paper,
    bg,
    card: WHITE,
    ink,
    // Muted copy is frequently small; preserve a WCAG-AA contrast floor against the page tone.
    muted: mix({ from: ink, percent: Math.max(tone.mutedMix, 65), to: bg }),
    hairline: mix({ from: ink, percent: tone.hairMix, to: bg }),
    tint: mix({ from: secondary, percent: tone.tintMix, to: WHITE }),
    emph: secondary,
    emphInk,
    price: emphInk,
    accent: primary,
    accentInk: mix({ from: primary, percent: EMPH_INK_MIX, to: ink }),
    onPrimary: onColor(rawPrimary),
    onSecondary: onColor(rawSecondary),
  };
}
