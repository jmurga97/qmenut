import { isBodyFontId, isHeadingFontId, QM_FONT_CATALOG, QM_FONT_IDS } from "@qmenut/ui/theme/font-catalog";
import { QM_KNOB_VALUES, QM_VARIANT_VALUES } from "@qmenut/ui/theme/presets";
import {
  DEFAULT_TEMPLATE,
  DEFAULT_TENANT_COLORS,
  presetShowsPhotos,
  QM_HEX_COLOR_PATTERN,
  qmEditableTemplateSchema,
  qmTenantThemeEditableSchema,
} from "@qmenut/ui/theme/tenant-theme-config";
import { z } from "zod";
import { extend } from "zod/mini";

import { i18n } from "~/lib/i18n";

import type { QmFontId } from "@qmenut/ui/theme/font-catalog";
import type { QmKnobs, QmVariants } from "@qmenut/ui/theme/presets";

const TEMPLATE_LABELS = {
  tapas: i18n.t("theme___Bar de tapas"),
  fine: i18n.t("theme___Alta cocina"),
  cafe: i18n.t("theme___Cafetería"),
  fast: i18n.t("theme___Comida rápida"),
  her: i18n.t("theme___Herencia"),
  bistro: i18n.t("theme___Bistró"),
  mercado: i18n.t("theme___Mercado"),
  nordico: i18n.t("theme___Nórdico"),
} as const satisfies Record<z.infer<typeof qmEditableTemplateSchema>, string>;
export const THEME_OPTIONS = qmEditableTemplateSchema.options.map((id) => ({ id, label: TEMPLATE_LABELS[id] }));

const NORMAL = i18n.t("theme___Normal");
const SOFT = i18n.t("theme___Suave");
const PRIMARY = i18n.t("theme___Primario");
const SECONDARY = i18n.t("theme___Secundario");
const TEXT = i18n.t("theme___Texto");
const SIMPLE = i18n.t("theme___Simple");
const FINE = i18n.t("theme___Finas");
const LARGE = i18n.t("theme___Grande");

/** [label, value labels]: typed against the engine's values, so a new value needs a label. */
type ChoiceLabels<T> = { [K in keyof T]: [string, Record<T[K] & string, string>] };

const KNOB_LABELS: ChoiceLabels<QmKnobs> = {
  density: [
    i18n.t("theme___Densidad"),
    { compact: i18n.t("theme___Compacta"), regular: NORMAL, airy: i18n.t("theme___Amplia") },
  ],
  corners: [
    i18n.t("theme___Esquinas"),
    { square: i18n.t("theme___Rectas"), crisp: FINE, soft: SOFT, round: i18n.t("theme___Redondas") },
  ],
  elevation: [
    i18n.t("theme___Relieve"),
    { flat: i18n.t("theme___Plano"), soft: SOFT, raised: i18n.t("theme___Elevado") },
  ],
  rules: [
    i18n.t("theme___Líneas"),
    {
      hairline: i18n.t("theme___Sutiles"),
      thin: FINE,
      medium: i18n.t("theme___Medias"),
      heavy: i18n.t("theme___Gruesas"),
    },
  ],
  paper: [
    i18n.t("theme___Papel"),
    {
      bright: i18n.t("theme___Blanco"),
      ivory: i18n.t("theme___Marfil"),
      linen: i18n.t("theme___Lino"),
      parchment: i18n.t("theme___Pergamino"),
      aged: i18n.t("theme___Papel antiguo"),
      kraft: i18n.t("theme___Kraft"),
      mist: i18n.t("theme___Gris"),
    },
  ],
  color: [
    i18n.t("theme___Intensidad"),
    { muted: i18n.t("theme___Apagada"), soft: SOFT, rich: i18n.t("theme___Intensa"), vivid: i18n.t("theme___Viva") },
  ],
  highlight: [
    i18n.t("theme___Selección"),
    { ink: i18n.t("theme___Tinta"), primary: PRIMARY, secondary: SECONDARY, tint: i18n.t("theme___Tinte") },
  ],
  bars: [
    i18n.t("theme___Barras de acento"),
    { none: i18n.t("theme___Sin barras"), primary: PRIMARY, secondary: SECONDARY },
  ],
  badges: [
    i18n.t("theme___Insignias"),
    { outline: i18n.t("theme___Contorno"), solid: i18n.t("theme___Rellenas"), soft: SOFT },
  ],
  typeSize: [
    i18n.t("theme___Tamaño"),
    { small: i18n.t("theme___Pequeño"), regular: NORMAL, large: LARGE, xl: i18n.t("theme___Muy grande") },
  ],
  weight: [
    i18n.t("theme___Grosor de platos y precios"),
    {
      light: i18n.t("theme___Ligero"),
      regular: NORMAL,
      bold: i18n.t("theme___Negrita"),
      heavy: i18n.t("theme___Extra"),
    },
  ],
  caps: [
    i18n.t("theme___Mayúsculas"),
    {
      none: i18n.t("theme___Ninguna"),
      labels: i18n.t("theme___Etiquetas"),
      spaced: i18n.t("theme___Espaciadas"),
      all: i18n.t("theme___Todo"),
    },
  ],
  numbers: [i18n.t("theme___Numerar secciones"), { on: i18n.t("theme___Sí"), off: i18n.t("theme___No") }],
  photoSize: [i18n.t("theme___Tamaño de foto"), { regular: NORMAL, large: LARGE }],
};

/** `signal` nav is reserved for the fixed QMenut look, so it has no label and is never offered. */
const VARIANT_LABELS: ChoiceLabels<Omit<QmVariants, "nav"> & { nav: Exclude<QmVariants["nav"], "signal"> }> = {
  header: [i18n.t("theme___Cabecera"), { title: i18n.t("theme___Título"), hero: i18n.t("theme___Foto de portada") }],
  categories: [i18n.t("theme___Categorías"), { text: TEXT, chips: i18n.t("theme___Píldoras") }],
  sections: [
    i18n.t("theme___Títulos de sección"),
    {
      plain: SIMPLE,
      underline: i18n.t("theme___Subrayado"),
      boxed: i18n.t("theme___Recuadro"),
      band: i18n.t("theme___Banda"),
    },
  ],
  featured: [
    i18n.t("theme___Destacado"),
    { stack: i18n.t("theme___Foto grande"), side: i18n.t("theme___Foto al lado"), minimal: i18n.t("theme___Sin foto") },
  ],
  dishes: [
    i18n.t("theme___Platos"),
    {
      lines: i18n.t("theme___Líneas"),
      plain: SIMPLE,
      cards: i18n.t("theme___Tarjetas"),
      grid: i18n.t("theme___Cuadrícula"),
    },
  ],
  nav: [
    i18n.t("theme___Navegación"),
    { bar: i18n.t("theme___Barra"), text: TEXT, floating: i18n.t("theme___Flotante"), solid: i18n.t("theme___Sólida") },
  ],
  modal: [
    i18n.t("theme___Ficha del plato"),
    { framed: i18n.t("theme___Enmarcada"), bleed: i18n.t("theme___A sangre"), tab: i18n.t("theme___Pestaña") },
  ],
  order: [
    i18n.t("theme___Botones de pedido"),
    {
      text: TEXT,
      outline: i18n.t("theme___Contorno"),
      tint: i18n.t("theme___Tinte"),
      solid: i18n.t("theme___Rellenos"),
    },
  ],
};

function toChoices<T>({
  group,
  labels,
  names,
}: {
  group: "knobs" | "variants";
  labels: ChoiceLabels<T>;
  names: (keyof T & string)[];
}) {
  return names.map((name) => {
    const [label, values] = labels[name];
    return {
      label,
      name: `${group}.${name}` as const,
      options: Object.entries<string>(values).map(([id, optionLabel]) => ({ id, label: optionLabel })),
    };
  });
}

export const VARIANT_CHOICES = toChoices({
  group: "variants",
  labels: VARIANT_LABELS,
  names: ["header", "categories", "sections", "featured", "dishes", "nav", "modal", "order"],
});

/** Knobs grouped as the editor shows them. */
export const KNOB_GROUPS = [
  {
    title: i18n.t("theme___Espacio y forma"),
    choices: toChoices({ group: "knobs", labels: KNOB_LABELS, names: ["density", "corners", "elevation", "rules"] }),
  },
  {
    title: i18n.t("theme___Color"),
    choices: toChoices({
      group: "knobs",
      labels: KNOB_LABELS,
      names: ["paper", "color", "highlight", "bars", "badges"],
    }),
  },
  {
    title: TEXT,
    choices: toChoices({
      group: "knobs",
      labels: KNOB_LABELS,
      names: ["typeSize", "weight", "caps", "numbers", "photoSize"],
    }),
  },
];

export const THEME_TEMPLATE_FONT_ID = "template" as const;

function buildFontOptions(isAllowed: (fontId: QmFontId) => boolean) {
  return [
    { id: THEME_TEMPLATE_FONT_ID, label: i18n.t("theme___La de la plantilla") },
    ...QM_FONT_IDS.filter((fontId) => isAllowed(fontId)).map((id) => ({ id, label: QM_FONT_CATALOG[id].label })),
  ];
}

export const HEADING_FONT_OPTIONS = buildFontOptions(isHeadingFontId);
export const BODY_FONT_OPTIONS = buildFontOptions(isBodyFontId);

const colorSchema = z.string().regex(QM_HEX_COLOR_PATTERN, i18n.t("theme___Color no válido"));
const { headingFont, bodyFont, knobs, variants } = qmTenantThemeEditableSchema.shape;

/** The shared editable schema, with the `"template"` font sentinel, `""` tagline and translated messages.
 *  `knobs`/`variants` hold only what the owner changed from the preset. */
export const themeFormSchema = extend(qmTenantThemeEditableSchema, {
  primary: colorSchema,
  secondary: colorSchema,
  tagline: z.string().trim().max(120, i18n.t("theme___Máximo 120 caracteres")),
  headingFont: z.literal(THEME_TEMPLATE_FONT_ID).or(headingFont.def.innerType),
  bodyFont: z.literal(THEME_TEMPLATE_FONT_ID).or(bodyFont.def.innerType),
  knobs: knobs.def.innerType,
  variants: variants.def.innerType,
});

/** Defaults derived from a template's preset so the photo flags match what the public menu shows. */
export function defaultThemeFormValues(template: ThemeFormValues["template"] = DEFAULT_TEMPLATE): ThemeFormValues {
  return {
    template,
    primary: DEFAULT_TENANT_COLORS.primary,
    secondary: DEFAULT_TENANT_COLORS.secondary,
    tagline: "",
    showMenuPhotos: presetShowsPhotos(template),
    showDishPhoto: presetShowsPhotos(template),
    headingFont: THEME_TEMPLATE_FONT_ID,
    bodyFont: THEME_TEMPLATE_FONT_ID,
    ...NO_OVERRIDES,
  };
}

const blank = (values: object) => Object.fromEntries(Object.keys(values).map((key) => [key, undefined]));

/** Every knob/variant key present but unset. `ThemeChoice` registers one field per key, so form
 *  values and defaults must carry the same keys or react-hook-form never clears `isDirty`. */
export const NO_OVERRIDES = {
  knobs: blank(QM_KNOB_VALUES) as ThemeFormValues["knobs"],
  variants: blank(QM_VARIANT_VALUES) as ThemeFormValues["variants"],
};

export function withAllOverrideKeys(values: ThemeFormValues): ThemeFormValues {
  return {
    ...values,
    knobs: { ...NO_OVERRIDES.knobs, ...values.knobs },
    variants: { ...NO_OVERRIDES.variants, ...values.variants },
  };
}
export type ThemeFormValues = z.infer<typeof themeFormSchema>;
