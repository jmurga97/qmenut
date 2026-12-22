import { deriveQmTheme, mix } from "./color-engine";
import { QM_FONT_CATALOG } from "./font-catalog";
import { presetShowsPhotos, resolveQmDesign } from "./tenant-theme-config";

import type { QmDerivedColors } from "./color-engine";
import type { QmDisplayMetrics } from "./font-catalog";
import type { QmKnobs, QmVariants } from "./presets";
import type { QmThemeInput } from "./tenant-theme-config";

export { getPaperColor } from "./color-engine";

type Tokens = Record<string, string>;

/**
 * Knob tables. Each row is one knob value; derivation functions below turn them into `--qm-*`
 * tokens. Values reproduce the legacy `cafe` and `fast` templates exactly (the presets of the
 * production tenants); keep that true when tuning.
 */
const DENSITY = {
  compact: { pad: 12, top: 12, bottom: 24, gap: 20, list: 12, headX: 16, headTop: 18, row: 11, rowX: 12, stack: 10 },
  regular: { pad: 18, top: 18, bottom: 30, gap: 30, list: 16, headX: 20, headTop: 20, row: 14, rowX: 10, stack: 8 },
  airy: { pad: 24, top: 20, bottom: 32, gap: 36, list: 20, headX: 24, headTop: 24, row: 16, rowX: 14, stack: 12 },
} as const;
const DENSITY_BOXES = {
  compact: { featured: "16px", promo: "16px", modalX: 20, chrome: 54 },
  regular: { featured: "18px", promo: "14px 16px", modalX: 20, chrome: 54 },
  airy: { featured: "18px", promo: "16px 18px", modalX: 24, chrome: 56 },
} as const;

/** `chip` = corner of the chips over the hero photo; omitted keeps the component's pill default. */
const CORNERS = {
  square: {
    base: 0,
    row: 0,
    photo: "0px",
    card: 0,
    sheet: 0,
    media: "0px",
    pill: "0px",
    logo: "0px",
    chip: "0px",
    button: "0px",
    box: 0,
    icon: "0px",
  },
  crisp: {
    base: 2,
    row: 2,
    photo: "2px",
    card: 2,
    sheet: 12,
    media: "2px",
    pill: "2px",
    logo: "2px",
    chip: "2px",
    button: "2px",
    box: 2,
    icon: "1px",
  },
  soft: {
    base: 16,
    row: 14,
    photo: "10px",
    card: 18,
    sheet: 24,
    media: "16px",
    pill: "999px",
    logo: "10px",
    chip: undefined,
    button: "12px",
    box: 12,
    icon: "8px",
  },
  round: {
    base: 20,
    row: 18,
    photo: "50%",
    card: 22,
    sheet: 26,
    media: "20px",
    pill: "999px",
    logo: "50%",
    chip: undefined,
    button: "50%",
    box: 20,
    icon: "50%",
  },
} as const;

const ELEVATION = {
  flat: { row: "none", surface: "none", card: "none" },
  soft: { row: "none", surface: "0 8px 24px rgba(54,43,34,.07)", card: "0 6px 18px rgba(40,30,20,.05)" },
  raised: {
    row: "0 8px 22px rgba(28,24,21,.09)",
    surface: "0 12px 30px rgba(28,24,21,.10)",
    card: "0 10px 26px rgba(40,30,20,.10)",
  },
} as const;

const RULE_PX = { hairline: 1, thin: 1, medium: 2, heavy: 3 } as const;

const TYPE_SIZE = {
  small: { title: 24, hero: 24, featured: 20, row: 15, price: 15, modal: "1.5rem", modalPrice: "1.25rem", promo: 64 },
  regular: { title: 31, hero: 22, featured: 18, row: 15, price: 17, modal: "2rem", modalPrice: "1.375rem", promo: 64 },
  large: { title: 34, hero: 24, featured: 21, row: 16, price: 18, modal: "2.25rem", modalPrice: "1.5rem", promo: 72 },
  xl: { title: 38, hero: 26, featured: 24, row: 17, price: 20, modal: "2.375rem", modalPrice: "1.625rem", promo: 86 },
} as const;

const CAPS = {
  none: { eyebrow: "none", eyebrowLs: 0.5, dish: "none", nameLs: 0 },
  labels: { eyebrow: "uppercase", eyebrowLs: 1, dish: "none", nameLs: 0 },
  spaced: { eyebrow: "uppercase", eyebrowLs: 3, dish: "none", nameLs: 0 },
  all: { eyebrow: "uppercase", eyebrowLs: 2, dish: "uppercase", nameLs: 0.8 },
} as const;

const WEIGHT = {
  light: { dish: 500, price: 500 },
  regular: { dish: 600, price: 600 },
  bold: { dish: 700, price: 700 },
  heavy: { dish: 700, price: 800 },
} as const;

const PHOTO_SIZE = {
  regular: {
    thumb: "54px",
    featured: "116px",
    hero: "148px",
    gap: "11px",
    scrim: "linear-gradient(180deg, rgba(30,22,16,.04), rgba(30,22,16,.56))",
  },
  large: {
    thumb: "60px",
    featured: "132px",
    hero: "166px",
    gap: "12px",
    scrim: "linear-gradient(180deg, rgba(10,9,8,.04), rgba(10,9,8,.78))",
  },
} as const;

const BARS = {
  none: "none",
  primary: "4px solid var(--qm-primary)",
  secondary: "6px solid var(--qm-secondary)",
} as const;

/** Fallback for heading faces without catalog metrics. */
const DEFAULT_DISPLAY: QmDisplayMetrics = { weight: 600, numWeight: 600, scale: 1, leading: 1.05, tracking: -0.015 };

/**
 * Mobile-first type scale, in px at scale 1. Emitted pre-multiplied by the heading face's scale so
 * component CSS uses `var(--qm-text-*)` directly. `2xs` keeps a 10px legibility floor.
 */
const TEXT_SCALE = {
  "--qm-text-2xs": 10,
  "--qm-text-xs": 11,
  "--qm-text-sm": 12,
  "--qm-text-md": 13.5,
  "--qm-text-lg": 15,
  "--qm-text-xl": 17,
  "--qm-text-2xl": 22,
  "--qm-text-display": 29,
} as const;

const px = (value: number): string => `${value}px`;

interface DeriveArgs {
  colors: QmDerivedColors;
  knobs: QmKnobs;
  variants: QmVariants;
}

function typographyTokens({ knobs, display }: { knobs: QmKnobs; display: QmDisplayMetrics }): Tokens {
  const caps = CAPS[knobs.caps];
  const weight = WEIGHT[knobs.weight];
  const scaled = (base: number, floor: number) => px(Math.max(floor, Math.round(base * display.scale * 10) / 10));

  return {
    "--qm-hw": String(display.weight),
    "--qm-dish-weight": String(weight.dish),
    "--qm-num-weight": String(display.numWeight),
    "--qm-price-weight": String(weight.price),
    "--qm-fs": String(display.scale),
    "--qm-name-ls": px(caps.nameLs),
    "--qm-eyebrow-tt": caps.eyebrow,
    "--qm-eyebrow-ls": px(caps.eyebrowLs),
    "--qm-dish-tt": caps.dish,
    "--qm-num": knobs.numbers === "on" ? "inline" : "none",
    ...Object.fromEntries(
      Object.entries(TEXT_SCALE).map(([token, base]) => [token, scaled(base, token === "--qm-text-2xs" ? 10 : 0)]),
    ),
  };
}

function shellTokens({ knobs, variants, colors }: DeriveArgs): Tokens {
  const density = DENSITY[knobs.density];
  const corners = CORNERS[knobs.corners];
  const type = TYPE_SIZE[knobs.typeSize];
  const photo = PHOTO_SIZE[knobs.photoSize];
  const elevation = ELEVATION[knobs.elevation];

  return {
    "--qm-shell-max": "430px",
    "--qm-touch-min": "44px",
    "--qm-nav-height": "64px",
    "--qm-shell-pad-x": px(density.pad),
    "--qm-content-top": px(density.top),
    "--qm-content-bottom": px(density.bottom),
    "--qm-section-gap": px(density.gap),
    "--qm-list-gap": px(density.list),
    "--qm-header-pad-x": px(density.headX),
    "--qm-header-pad-top": px(density.headTop),
    "--qm-header-title-size": px(type.title),
    "--qm-hero-scrim": photo.scrim,
    "--qm-hero-name-size": px(type.hero),
    "--qm-hero-logo-radius": corners.logo,
    ...(corners.chip ? { "--qm-hero-chip-radius": corners.chip } : {}),
    "--qm-hero-h": photo.hero,
    "--qm-radius": px(corners.base),
    "--qm-bw": "1px",
    "--qm-rule": px(RULE_PX[knobs.rules]),
    "--qm-card-shadow": elevation.card,
    "--qm-surface-bg": colors.card,
    "--qm-surface-border": `1px solid ${colors.hairline}`,
    "--qm-surface-radius": px(corners.base),
    "--qm-surface-shadow": elevation.surface,
    "--qm-promo-discount-width": px(type.promo),
    "--qm-promo-body-pad": DENSITY_BOXES[knobs.density].promo,
    "--qm-map-link-icon-display": variants.nav === "bar" || variants.nav === "text" ? "none" : "inline-flex",
  };
}

/** Dish rows and the featured card: `dishes` and `featured` variants over density/corners/elevation. */
function listTokens({ knobs, variants, showMenuPhotos }: DeriveArgs & { showMenuPhotos: boolean }): Tokens {
  const density = DENSITY[knobs.density];
  const corners = CORNERS[knobs.corners];
  const type = TYPE_SIZE[knobs.typeSize];
  const photo = PHOTO_SIZE[knobs.photoSize];
  const raised = knobs.elevation === "raised";
  const card = variants.dishes === "cards" || variants.dishes === "grid";
  const minimal = variants.featured === "minimal";
  const rowBorder = {
    lines: "1px solid var(--qm-hairline)",
    plain: "none",
    cards: raised ? "none" : "1px solid var(--qm-hairline)",
    grid: raised ? "none" : "1px solid var(--qm-hairline)",
  }[variants.dishes];

  return {
    "--qm-row-bg": card ? "var(--qm-card)" : "transparent",
    "--qm-row-border": rowBorder,
    "--qm-row-radius": px(corners.row),
    "--qm-row-pad": px(density.row),
    "--qm-row-pad-x": card ? px(density.rowX) : "0px",
    "--qm-row-shadow": card ? ELEVATION[knobs.elevation].row : "none",
    "--qm-row-stack-gap": card ? px(density.stack) : "0px",
    "--qm-row-name-size": px(type.row),
    "--qm-row-price-size": px(type.price),
    "--qm-row-photo-radius": corners.photo,
    "--qm-row-gap": showMenuPhotos ? photo.gap : "14px",
    "--qm-item-align": showMenuPhotos ? "center" : "baseline",
    "--qm-dish-pw": photo.thumb,
    "--qm-dish-ph": photo.thumb,
    "--qm-featured-bg": minimal ? "transparent" : "var(--qm-card)",
    "--qm-featured-border": minimal || raised ? "none" : "1px solid var(--qm-hairline)",
    "--qm-featured-cap": minimal ? "none" : BARS[knobs.bars],
    "--qm-featured-radius": minimal ? "0px" : px(corners.card),
    "--qm-featured-body-pad": minimal ? "0px" : DENSITY_BOXES[knobs.density].featured,
    "--qm-featured-name-size": px(type.featured),
    "--qm-featured-ih": photo.featured,
  };
}

/** Section headers and their secondary headings: the `sections` variant. */
function sectionTokens({ knobs, variants }: DeriveArgs): Tokens {
  const corners = CORNERS[knobs.corners];
  const rail = BARS[knobs.bars];
  const ruleColor = knobs.rules === "hairline" ? "var(--qm-hairline)" : "var(--qm-section-ink)";
  const divider = `var(--qm-rule) solid ${ruleColor}`;
  const base = {
    "--qm-section-bg": "transparent",
    "--qm-section-ink": "var(--qm-ink)",
    "--qm-section-muted": "var(--qm-muted)",
    "--qm-section-radius": "0px",
    "--qm-section-border": "none",
    "--qm-section-divider": divider,
    "--qm-section-rail": rail,
  };
  const quietHeading = {
    "--qm-secondary-heading-bg": "transparent",
    "--qm-secondary-heading-border": "none",
    "--qm-secondary-heading-color": "var(--qm-ink)",
    "--qm-secondary-heading-icon-bg": "transparent",
    "--qm-secondary-heading-icon-color": "var(--qm-ink)",
    "--qm-secondary-heading-icon-display": "none",
    "--qm-secondary-heading-icon-radius": "0px",
    "--qm-secondary-heading-radius": "0px",
    "--qm-secondary-heading-rail": rail,
  };

  switch (variants.sections) {
    case "plain":
      return {
        ...base,
        "--qm-section-pad": "0px",
        "--qm-section-divider": "none",
        ...quietHeading,
        "--qm-secondary-heading-padding": "2px 0 2px 12px",
        "--qm-secondary-heading-rail": knobs.bars === "none" ? "2px solid var(--qm-primary)" : rail,
      };
    case "underline":
      return {
        ...base,
        "--qm-section-pad": knobs.bars === "none" ? "0 0 10px" : "0 0 10px 12px",
        ...underlineHeading({ knobs, rail, corners }),
      };
    case "boxed":
      return {
        ...base,
        "--qm-section-muted": "var(--qm-emph-ink)",
        "--qm-section-pad": "12px 14px",
        "--qm-section-radius": px(corners.box),
        "--qm-section-border": "1px solid var(--qm-hairline)",
        ...quietHeading,
        "--qm-secondary-heading-bg": "var(--qm-card)",
        "--qm-secondary-heading-border": "1px solid var(--qm-hairline)",
        "--qm-secondary-heading-padding": "9px 12px",
        "--qm-secondary-heading-radius": corners.pill === "999px" ? px(corners.box) : corners.pill,
      };
    case "band":
      return {
        ...base,
        "--qm-section-bg": "var(--qm-primary)",
        "--qm-section-ink": "var(--qm-on-primary)",
        "--qm-section-muted": "color-mix(in oklab, var(--qm-on-primary) 72%, var(--qm-primary))",
        "--qm-section-pad": "12px 14px",
        "--qm-section-radius": px(corners.box),
        "--qm-secondary-heading-bg": "var(--qm-primary)",
        "--qm-secondary-heading-border": "none",
        "--qm-secondary-heading-color": "var(--qm-on-primary)",
        "--qm-secondary-heading-icon-bg": "var(--qm-secondary)",
        "--qm-secondary-heading-icon-color": "var(--qm-on-secondary)",
        "--qm-secondary-heading-icon-display": "inline-flex",
        "--qm-secondary-heading-icon-radius": corners.icon,
        "--qm-secondary-heading-padding": "8px 10px",
        "--qm-secondary-heading-radius": px(corners.box),
        "--qm-secondary-heading-rail": "none",
      };
  }
}

/** Under an underlined section, the secondary heading takes the `highlight` color's form. */
function underlineHeading({
  knobs,
  rail,
  corners,
}: {
  knobs: QmKnobs;
  rail: string;
  corners: (typeof CORNERS)[QmKnobs["corners"]];
}): Tokens {
  const shared = { "--qm-secondary-heading-rail": rail, "--qm-secondary-heading-icon-radius": corners.icon };
  if (knobs.highlight === "tint") {
    return {
      ...shared,
      "--qm-secondary-heading-bg": "var(--qm-tint)",
      "--qm-secondary-heading-border": "1px solid var(--qm-hairline)",
      "--qm-secondary-heading-color": "var(--qm-emph-ink)",
      "--qm-secondary-heading-icon-bg": "transparent",
      "--qm-secondary-heading-icon-color": "var(--qm-emph-ink)",
      "--qm-secondary-heading-icon-display": "none",
      "--qm-secondary-heading-padding": "8px 14px",
      "--qm-secondary-heading-radius": corners.pill,
    };
  }
  if (knobs.highlight === "primary") {
    return {
      ...shared,
      "--qm-secondary-heading-bg": "transparent",
      "--qm-secondary-heading-border": "1px solid var(--qm-ink)",
      "--qm-secondary-heading-color": "var(--qm-ink)",
      "--qm-secondary-heading-icon-bg": "var(--qm-primary)",
      "--qm-secondary-heading-icon-color": "var(--qm-on-primary)",
      "--qm-secondary-heading-icon-display": "inline-flex",
      "--qm-secondary-heading-padding": "7px 9px",
      "--qm-secondary-heading-radius": corners.pill === "999px" ? px(corners.box) : corners.pill,
    };
  }
  return {
    ...shared,
    "--qm-secondary-heading-bg": "transparent",
    "--qm-secondary-heading-border": "none",
    "--qm-secondary-heading-color": "var(--qm-muted)",
    "--qm-secondary-heading-icon-bg": "transparent",
    "--qm-secondary-heading-icon-color": "var(--qm-ink)",
    "--qm-secondary-heading-icon-display": "none",
    "--qm-secondary-heading-icon-radius": "0px",
    "--qm-secondary-heading-padding": "4px 0",
    "--qm-secondary-heading-radius": "0px",
  };
}

/** Active fill for chips and the modal's close button: the `highlight` knob. */
const HIGHLIGHT = {
  ink: { bg: "var(--qm-ink)", color: "var(--qm-card)" },
  primary: { bg: "var(--qm-primary)", color: "var(--qm-on-primary)" },
  secondary: { bg: "var(--qm-secondary)", color: "var(--qm-on-secondary)" },
  tint: { bg: "var(--qm-tint)", color: "var(--qm-emph-ink)" },
} as const;

function categoryTokens({ knobs, variants }: DeriveArgs): Tokens {
  if (variants.categories === "text") {
    return {
      "--qm-category-radius": "0px",
      "--qm-category-bg": "transparent",
      "--qm-category-border": "none",
      "--qm-category-gap": "0px",
      "--qm-category-separator": "1px solid var(--qm-hairline)",
      "--qm-category-active-bg": "transparent",
      "--qm-category-active-color": "var(--qm-ink)",
      "--qm-category-active-border": "none",
    };
  }

  const active = HIGHLIGHT[knobs.highlight];
  return {
    "--qm-category-radius": CORNERS[knobs.corners].pill,
    "--qm-category-bg": "var(--qm-card)",
    "--qm-category-border": "1px solid var(--qm-hairline)",
    "--qm-category-gap": "8px",
    "--qm-category-separator": "none",
    "--qm-category-active-bg": active.bg,
    "--qm-category-active-color": active.color,
    "--qm-category-active-border": "1px solid transparent",
  };
}

const MODAL = {
  framed: {
    ratio: "3 / 2",
    handle: { overhang: "0px", width: "64px", height: "32px", bg: "transparent", radius: "0px" },
  },
  bleed: {
    ratio: "16 / 10",
    handle: { overhang: "0px", width: "68px", height: "32px", bg: "transparent", radius: "0px" },
  },
  tab: {
    ratio: "4 / 3",
    handle: { overhang: "16px", width: "82px", height: "36px", bg: "var(--qm-card)", radius: "999px 999px 0 0" },
  },
} as const;

function modalTokens({ knobs, variants, colors, display }: DeriveArgs & { display: QmDisplayMetrics }): Tokens {
  const box = DENSITY_BOXES[knobs.density];
  const corners = CORNERS[knobs.corners];
  const type = TYPE_SIZE[knobs.typeSize];
  const modal = MODAL[variants.modal];
  const outlined = { bg: "var(--qm-card)", border: "1px solid var(--qm-ink)", color: "var(--qm-ink)" };
  const close = {
    ink: outlined,
    secondary: outlined,
    primary: { bg: "var(--qm-primary)", border: "none", color: "var(--qm-on-primary)" },
    tint: { bg: "var(--qm-tint)", border: "1px solid var(--qm-hairline)", color: "var(--qm-emph-ink)" },
  }[knobs.highlight];
  const inset = { framed: px(box.modalX), bleed: "0px", tab: "12px" }[variants.modal];
  const leadRule = variants.dishes === "lines" ? "1px solid var(--qm-ink)" : "1px solid var(--qm-hairline)";
  const leadBorder = variants.modal === "tab" ? "none" : leadRule;

  return {
    "--qm-sheet-max": "min(760px, 90dvh)",
    "--qm-sheet-min": "0px",
    "--qm-sheet-handle": colors.hairline,
    "--qm-sheet-radius": px(corners.sheet),
    "--qm-sheet-photo-radius": variants.modal === "bleed" ? "0px" : corners.media,
    "--qm-modal-pad-x": px(box.modalX),
    "--qm-modal-chrome-height": px(box.chrome),
    "--qm-modal-title-size": type.modal,
    "--qm-modal-title-leading": String(display.leading),
    "--qm-modal-title-tracking": `${display.tracking}em`,
    "--qm-modal-price-size": type.modalPrice,
    "--qm-modal-media-inset": inset,
    "--qm-modal-photo-ratio": modal.ratio,
    "--qm-modal-photo-border":
      variants.modal === "framed" && knobs.bars !== "none" ? "1px solid var(--qm-hairline)" : "none",
    "--qm-modal-photo-cap": BARS[knobs.bars],
    "--qm-modal-lead-bg": "transparent",
    "--qm-modal-lead-border": leadBorder,
    "--qm-modal-lead-rail": BARS[knobs.bars],
    "--qm-modal-section-border": "1px solid var(--qm-hairline)",
    "--qm-modal-handle-overhang": modal.handle.overhang,
    "--qm-modal-handle-width": modal.handle.width,
    "--qm-modal-handle-height": modal.handle.height,
    "--qm-modal-handle-bg": modal.handle.bg,
    "--qm-modal-handle-border": "none",
    "--qm-modal-handle-radius": modal.handle.radius,
    "--qm-modal-close-bg": close.bg,
    "--qm-modal-close-border": close.border,
    "--qm-modal-close-color": close.color,
    "--qm-modal-close-radius": corners.button,
  };
}

function badgeTokens({ knobs, colors }: DeriveArgs): Tokens {
  const radius = px(CORNERS[knobs.corners].base);
  const tagInk = mix({ from: colors.secondary, percent: 80, to: colors.ink });

  switch (knobs.badges) {
    case "outline":
      return {
        "--qm-badge-bg": "transparent",
        "--qm-badge-color": colors.ink,
        "--qm-badge-bd": `1px solid ${colors.ink}`,
        "--qm-badge-radius": radius,
        "--qm-badge-weight": "700",
        "--qm-tag-bg": colors.tint,
        "--qm-tag-color": tagInk,
        "--qm-tag-bd": `1px solid ${mix({ from: colors.secondary, percent: 55, to: colors.bg })}`,
      };
    case "solid":
      return {
        "--qm-badge-bg": colors.secondary,
        "--qm-badge-color": colors.onSecondary,
        "--qm-badge-bd": "none",
        "--qm-badge-radius": radius,
        "--qm-badge-weight": "800",
        "--qm-tag-bg": colors.secondary,
        "--qm-tag-color": colors.onSecondary,
        "--qm-tag-bd": "none",
      };
    case "soft":
      return {
        "--qm-badge-bg": colors.tint,
        "--qm-badge-color": mix({ from: colors.secondary, percent: 78, to: colors.ink }),
        "--qm-badge-bd": "none",
        "--qm-badge-radius": "20px",
        "--qm-badge-weight": "700",
        "--qm-tag-bg": colors.tint,
        "--qm-tag-color": tagInk,
        "--qm-tag-bd": "none",
      };
  }
}

function navTokens({ knobs, variants, colors }: DeriveArgs): Tokens {
  const rule = px(RULE_PX[knobs.rules]);
  const icons = variants.nav === "text" || variants.nav === "signal" ? "none" : "inline-flex";
  const bar = {
    "--qm-nav-m": "0px",
    "--qm-nav-radius": "0px",
    "--qm-nav-bg": colors.card,
    "--qm-nav-bt": `${rule} solid ${colors.ink}`,
    "--qm-nav-shadow": "none",
    "--qm-nav-backdrop": "none",
    "--qm-nav-active-bg": "transparent",
    "--qm-nav-active-color": colors.accentInk,
    "--qm-nav-active-bd": `2px solid ${colors.accent}`,
    "--qm-nav-active-radius": "0px",
    "--qm-nav-muted": colors.muted,
    "--qm-nav-icon-display": icons,
  };

  switch (variants.nav) {
    case "bar":
    case "text":
      return bar;
    case "floating":
      return {
        ...bar,
        "--qm-nav-m": "12px",
        "--qm-nav-radius": "22px",
        "--qm-nav-bg": mix({ from: colors.card, percent: 78, to: "transparent" }),
        "--qm-nav-bt": `1px solid ${mix({ from: "#FFFFFF", percent: 55, to: "transparent" })}`,
        "--qm-nav-shadow": "0 14px 32px rgba(40,30,20,.20)",
        "--qm-nav-backdrop": "blur(20px) saturate(180%)",
        "--qm-nav-active-bg": mix({ from: colors.accent, percent: 16, to: "#FFFFFF" }),
        "--qm-nav-active-bd": "none",
        "--qm-nav-active-radius": "15px",
      };
    case "solid":
      return {
        ...bar,
        "--qm-nav-bg": colors.primary,
        "--qm-nav-bt": "none",
        "--qm-nav-active-color": colors.onPrimary,
        "--qm-nav-active-bd": `2px solid ${colors.onPrimary}`,
        "--qm-nav-muted": colors.onPrimaryMuted,
      };
    // Ming: hairline bar, ink label and a red signal dot on the current item.
    case "signal":
      return {
        ...bar,
        "--qm-nav-bt": `1px solid ${colors.hairline}`,
        "--qm-nav-active-color": colors.ink,
        "--qm-nav-active-bd": "2px solid transparent",
        "--qm-nav-dot": "inline-block",
      };
  }
}

/** Fills of the ordering controls (add button, stepper, cart bar): the `order` variant. */
const ORDER = {
  text: { bg: "transparent", color: "var(--qm-accent-ink)", border: "none", stepper: "transparent" },
  outline: {
    bg: "var(--qm-card)",
    color: "var(--qm-accent-ink)",
    border: "1px solid currentColor",
    stepper: "transparent",
  },
  tint: {
    bg: "var(--qm-tint)",
    color: "var(--qm-accent-ink)",
    border: "1px solid transparent",
    stepper: "var(--qm-tint)",
  },
  solid: {
    bg: "var(--qm-accent)",
    color: "var(--qm-on-accent)",
    border: "1px solid transparent",
    stepper: "var(--qm-tint)",
  },
} as const;

/**
 * Ordering controls. `text` writes the actions out (fine dining's printed look) and reserves a strip
 * under each dish for "Añadir"; icon variants reserve a square under the price instead.
 */
function orderTokens({ knobs, variants }: DeriveArgs): Tokens {
  const fill = ORDER[variants.order];
  const icon = variants.order !== "text";
  const radius = icon ? CORNERS[knobs.corners].pill : "0px";

  return {
    "--qm-order-icon-display": icon ? "inline-flex" : "none",
    "--qm-order-label-display": icon ? "none" : "inline",
    "--qm-order-bg": fill.bg,
    "--qm-order-color": fill.color,
    "--qm-order-border": fill.border,
    "--qm-order-radius": radius,
    "--qm-order-shadow": variants.order === "solid" ? ELEVATION[knobs.elevation].card : "none",
    "--qm-order-size": icon ? "36px" : "28px",
    "--qm-order-reserve-w": icon ? "44px" : "0px",
    "--qm-order-reserve-h": icon ? "44px" : "0px",
    "--qm-order-reserve-row": icon ? "0px" : "38px",
    "--qm-stepper-bg": fill.stepper,
    "--qm-stepper-border": fill.stepper === "transparent" ? "1px solid var(--qm-hairline)" : "1px solid transparent",
    "--qm-cart-radius": icon ? radius : "var(--qm-surface-radius)",
  };
}

function colorTokens(colors: QmDerivedColors): Tokens {
  return {
    "--qm-primary": colors.primary,
    "--qm-secondary": colors.secondary,
    "--qm-emph": colors.emph,
    "--qm-emph-ink": colors.emphInk,
    "--qm-accent": colors.accent,
    "--qm-accent-ink": colors.accentInk,
    "--qm-on-accent": colors.onPrimary,
    "--qm-cta": colors.cta,
    "--qm-on-cta": colors.onCta,
    "--qm-bg": colors.bg,
    "--qm-card": colors.card,
    "--qm-ink": colors.ink,
    "--qm-muted": colors.muted,
    "--qm-hairline": colors.hairline,
    "--qm-on-primary": colors.onPrimary,
    "--qm-on-secondary": colors.onSecondary,
    "--qm-tint": colors.tint,
    "--qm-price": colors.price,
    "--qm-fill": mix({ from: colors.ink, percent: 12, to: "#FFFFFF" }),
    "--qm-ph": `repeating-linear-gradient(45deg,${mix({ from: colors.primary, percent: 9, to: colors.paper })} 0 9px,${mix({ from: colors.primary, percent: 4, to: colors.paper })} 9px 18px)`,
  };
}

/**
 * Builds the full `--qm-*` variable map for a tenant: the preset's knobs and variants merged with
 * the tenant's overrides, its colors and fonts. Pure — no DOM access — so it also previews or diffs
 * a theme before applying it.
 */
export function buildQmThemeVars(input: QmThemeInput & { showMenuPhotos?: boolean; showDishPhoto?: boolean }): Tokens {
  const { knobs, variants, fonts, primary, secondary } = resolveQmDesign(input);
  const colors = deriveQmTheme({ primary, secondary, paper: knobs.paper, color: knobs.color });
  const display = QM_FONT_CATALOG[fonts.heading].display ?? DEFAULT_DISPLAY;
  const args = { colors, knobs, variants };
  const presetPhotos = presetShowsPhotos(input.template);

  return {
    ...colorTokens(colors),
    "--qm-heading": QM_FONT_CATALOG[fonts.heading].stack,
    "--qm-body": QM_FONT_CATALOG[fonts.body].stack,
    ...(fonts.mono ? { "--qm-mono": QM_FONT_CATALOG[fonts.mono].stack } : {}),
    ...typographyTokens({ knobs, display }),
    ...shellTokens(args),
    ...listTokens({ ...args, showMenuPhotos: input.showMenuPhotos ?? presetPhotos }),
    ...sectionTokens(args),
    ...categoryTokens(args),
    ...modalTokens({ ...args, display }),
    ...badgeTokens(args),
    ...navTokens(args),
    ...orderTokens(args),
    "--qm-photo": (input.showDishPhoto ?? presetPhotos) ? "block" : "none",
  };
}

/** Computes and applies the full theme onto `el` — descendant shadow-DOM components inherit
 *  these custom properties through the CSS cascade. */
export function applyQmTheme(el: HTMLElement, input: QmThemeInput): void {
  for (const [property, value] of Object.entries(buildQmThemeVars(input))) {
    el.style.setProperty(property, value);
  }
}

/** Pixel sizes the web needs for responsive image `sizes`; mirrors `--qm-shell-pad-x` and `--qm-dish-pw`. */
export function getQmPhotoMetrics(knobs: QmKnobs): { shellPadX: number; thumb: number } {
  return { shellPadX: DENSITY[knobs.density].pad, thumb: Number(PHOTO_SIZE[knobs.photoSize].thumb.replace("px", "")) };
}
