import type { QmFontId } from "./font-catalog";

/**
 * The theme's three layers (see docs/adr/0009):
 *
 * - **Knobs**: high-level design decisions; `apply-theme.ts` derives every `--qm-*` token from them.
 * - **Variants**: the structure of each page zone, rendered by components and the web app.
 * - **Presets**: named knob values + variants + fonts. A tenant picks one and may override any knob
 *   or variant, so a preset is only a starting point.
 */
export const QM_KNOB_VALUES = {
  density: ["compact", "regular", "airy"],
  corners: ["square", "crisp", "soft", "round"],
  elevation: ["flat", "soft", "raised"],
  rules: ["hairline", "thin", "medium", "heavy"],
  paper: ["bright", "ivory", "linen", "parchment", "kraft", "mist"],
  color: ["muted", "soft", "rich", "vivid"],
  typeSize: ["small", "regular", "large", "xl"],
  caps: ["none", "labels", "spaced", "all"],
  weight: ["light", "regular", "bold", "heavy"],
  photoSize: ["regular", "large"],
  badges: ["outline", "solid", "soft"],
  highlight: ["ink", "primary", "secondary", "tint"],
  bars: ["none", "primary", "secondary"],
  numbers: ["on", "off"],
} as const;

/** `signal` (Ming's red-dot nav) belongs to the fixed QMenut look and is never offered to tenants. */
export const QM_VARIANT_VALUES = {
  header: ["title", "hero"],
  categories: ["text", "chips"],
  sections: ["plain", "underline", "boxed", "band"],
  featured: ["stack", "side", "minimal"],
  dishes: ["lines", "plain", "cards", "grid"],
  nav: ["bar", "text", "floating", "solid", "signal"],
  modal: ["framed", "bleed", "tab"],
} as const;

export type QmKnobs = { -readonly [K in keyof typeof QM_KNOB_VALUES]: (typeof QM_KNOB_VALUES)[K][number] };
export type QmVariants = { -readonly [K in keyof typeof QM_VARIANT_VALUES]: (typeof QM_VARIANT_VALUES)[K][number] };

export interface QmPreset {
  label: string;
  fonts: { heading: QmFontId; body: QmFontId; mono?: QmFontId };
  knobs: QmKnobs;
  variants: QmVariants;
  /** Colors that replace the tenant's own, for a preset with a fixed look. */
  fixedColors?: { primary: string; secondary: string };
}

export const PRESETS = {
  fine: {
    label: "Alta cocina",
    fonts: { heading: "cormorant-garamond", body: "jost" },
    knobs: {
      density: "airy",
      corners: "square",
      elevation: "flat",
      rules: "thin",
      paper: "ivory",
      color: "muted",
      typeSize: "large",
      caps: "spaced",
      weight: "regular",
      photoSize: "regular",
      badges: "outline",
      highlight: "ink",
      bars: "none",
      numbers: "on",
    },
    variants: {
      header: "title",
      categories: "text",
      sections: "plain",
      featured: "minimal",
      dishes: "lines",
      nav: "text",
      modal: "framed",
    },
  },
  her: {
    label: "Herencia",
    fonts: { heading: "yeseva-one", body: "spectral" },
    knobs: {
      density: "regular",
      corners: "crisp",
      elevation: "flat",
      rules: "medium",
      paper: "parchment",
      color: "rich",
      typeSize: "regular",
      caps: "labels",
      weight: "light",
      photoSize: "regular",
      badges: "solid",
      highlight: "secondary",
      bars: "secondary",
      numbers: "on",
    },
    variants: {
      header: "title",
      categories: "chips",
      sections: "boxed",
      featured: "side",
      dishes: "cards",
      nav: "bar",
      modal: "framed",
    },
  },
  fast: {
    label: "Comida rápida",
    fonts: { heading: "anton", body: "barlow" },
    knobs: {
      density: "compact",
      corners: "soft",
      elevation: "raised",
      rules: "medium",
      paper: "bright",
      color: "vivid",
      typeSize: "xl",
      caps: "labels",
      weight: "heavy",
      photoSize: "large",
      badges: "solid",
      highlight: "primary",
      bars: "secondary",
      numbers: "off",
    },
    variants: {
      header: "hero",
      categories: "chips",
      sections: "band",
      featured: "stack",
      dishes: "cards",
      nav: "floating",
      modal: "bleed",
    },
  },
  cafe: {
    label: "Cafetería",
    fonts: { heading: "quicksand", body: "nunito-sans" },
    knobs: {
      density: "regular",
      corners: "round",
      elevation: "soft",
      rules: "thin",
      paper: "linen",
      color: "soft",
      typeSize: "regular",
      caps: "none",
      weight: "bold",
      photoSize: "regular",
      badges: "soft",
      highlight: "tint",
      bars: "none",
      numbers: "off",
    },
    variants: {
      header: "hero",
      categories: "chips",
      sections: "underline",
      featured: "stack",
      dishes: "plain",
      nav: "floating",
      modal: "tab",
    },
  },
  tapas: {
    label: "Bar de tapas",
    fonts: { heading: "bebas-neue", body: "work-sans" },
    knobs: {
      density: "regular",
      corners: "crisp",
      elevation: "flat",
      rules: "heavy",
      paper: "kraft",
      color: "rich",
      typeSize: "large",
      caps: "all",
      weight: "regular",
      photoSize: "regular",
      badges: "solid",
      highlight: "primary",
      bars: "primary",
      numbers: "off",
    },
    variants: {
      header: "title",
      categories: "chips",
      sections: "underline",
      featured: "side",
      dishes: "lines",
      nav: "solid",
      modal: "framed",
    },
  },
  bistro: {
    label: "Bistró",
    fonts: { heading: "playfair-display", body: "dm-sans" },
    knobs: {
      density: "airy",
      corners: "crisp",
      elevation: "flat",
      rules: "thin",
      paper: "ivory",
      color: "soft",
      typeSize: "large",
      caps: "spaced",
      weight: "regular",
      photoSize: "regular",
      badges: "outline",
      highlight: "ink",
      bars: "none",
      numbers: "on",
    },
    variants: {
      header: "title",
      categories: "text",
      sections: "underline",
      featured: "stack",
      dishes: "grid",
      nav: "bar",
      modal: "framed",
    },
  },
  mercado: {
    label: "Mercado",
    fonts: { heading: "barlow", body: "work-sans" },
    knobs: {
      density: "compact",
      corners: "soft",
      elevation: "soft",
      rules: "medium",
      paper: "kraft",
      color: "vivid",
      typeSize: "xl",
      caps: "labels",
      weight: "heavy",
      photoSize: "large",
      badges: "solid",
      highlight: "primary",
      bars: "primary",
      numbers: "off",
    },
    variants: {
      header: "hero",
      categories: "chips",
      sections: "band",
      featured: "stack",
      dishes: "grid",
      nav: "solid",
      modal: "bleed",
    },
  },
  nordico: {
    label: "Nórdico",
    fonts: { heading: "jost", body: "dm-sans" },
    knobs: {
      density: "regular",
      corners: "soft",
      elevation: "flat",
      rules: "hairline",
      paper: "mist",
      color: "muted",
      typeSize: "regular",
      caps: "none",
      weight: "light",
      photoSize: "regular",
      badges: "soft",
      highlight: "tint",
      bars: "none",
      numbers: "off",
    },
    variants: {
      header: "hero",
      categories: "chips",
      sections: "plain",
      featured: "side",
      dishes: "plain",
      nav: "floating",
      modal: "tab",
    },
  },
  qmenut: {
    // Basic plan's fixed look: between Fine Dining and a casual menu, so it suits any restaurant and
    // reads well without dish photos (cover and logo only). Never offered in the admin preset picker.
    label: "QMenut",
    fonts: { heading: "playfair-display", body: "jost" },
    knobs: {
      density: "regular",
      corners: "crisp",
      elevation: "flat",
      rules: "thin",
      paper: "ivory",
      color: "soft",
      typeSize: "regular",
      caps: "labels",
      weight: "regular",
      photoSize: "regular",
      badges: "outline",
      highlight: "ink",
      bars: "none",
      numbers: "on",
    },
    variants: {
      header: "hero",
      categories: "chips",
      sections: "underline",
      featured: "stack",
      dishes: "lines",
      nav: "bar",
      modal: "framed",
    },
    fixedColors: { primary: "#2E2925", secondary: "#8C5A3C" },
  },
} satisfies Record<string, QmPreset>;

export type QmTemplateName = keyof typeof PRESETS;

/** Preset lookup typed to the shared shape (the literal `PRESETS` type is too narrow to read optional fields). */
export function getPreset(template: QmTemplateName): QmPreset {
  return PRESETS[template];
}

export function isQmTemplateName(value: unknown): value is QmTemplateName {
  return typeof value === "string" && Object.hasOwn(PRESETS, value);
}
