import { z } from "zod/mini";

import { isBodyFontId, isHeadingFontId, QM_FONT_IDS } from "./font-catalog";
import { getPreset, isQmTemplateName, PRESETS, QM_KNOB_VALUES, QM_VARIANT_VALUES } from "./presets";

import type { QmFontId } from "./font-catalog";
import type { QmKnobs, QmPreset, QmTemplateName, QmVariants } from "./presets";

/** Presets a tenant can pick; `qmenut` is the fixed Basic-plan look. */
export const qmEditableTemplateSchema = z.enum(
  Object.keys(PRESETS).filter((name): name is Exclude<QmTemplateName, "qmenut"> => name !== "qmenut"),
);

export const QM_HEX_COLOR_PATTERN = /^#(?:[\dA-Fa-f]{3}|[\dA-Fa-f]{6})$/;

const hexColorSchema = z.string().check(z.trim(), z.regex(QM_HEX_COLOR_PATTERN, "Color hexadecimal no válido"));
const taglineSchema = z.string().check(z.trim(), z.maxLength(120));
const headingFontSchema = z.enum(QM_FONT_IDS).check(z.refine(isHeadingFontId, "La fuente no es válida para títulos"));
const bodyFontSchema = z.enum(QM_FONT_IDS).check(z.refine(isBodyFontId, "La fuente no es válida para el cuerpo"));
const restaurantNameSchema = z.string().check(z.maxLength(80));
const K = QM_KNOB_VALUES;
const V = QM_VARIANT_VALUES;

/** Knob overrides over the preset. */
export const qmKnobsSchema = z.partial(
  z.object({
    density: z.enum(K.density),
    corners: z.enum(K.corners),
    elevation: z.enum(K.elevation),
    rules: z.enum(K.rules),
    paper: z.enum(K.paper),
    color: z.enum(K.color),
    typeSize: z.enum(K.typeSize),
    caps: z.enum(K.caps),
    weight: z.enum(K.weight),
    photoSize: z.enum(K.photoSize),
    badges: z.enum(K.badges),
    highlight: z.enum(K.highlight),
    bars: z.enum(K.bars),
    numbers: z.enum(K.numbers),
  }),
);

/** Structure-variant overrides over the preset. */
export const qmVariantsSchema = z.partial(
  z.object({
    header: z.enum(V.header),
    categories: z.enum(V.categories),
    sections: z.enum(V.sections),
    featured: z.enum(V.featured),
    dishes: z.enum(V.dishes),
    nav: z.enum(V.nav),
    modal: z.enum(V.modal),
    order: z.enum(V.order),
  }),
);

/**
 * The tenant's own choices: the only fields written to `TENANT_THEME`. `template` holds a preset id
 * (the five legacy template names are presets); `knobs`/`variants` hold only differences from it.
 */
export const qmTenantThemeEditableSchema = z.object({
  template: qmEditableTemplateSchema,
  primary: hexColorSchema,
  secondary: hexColorSchema,
  tagline: z.optional(taglineSchema),
  showMenuPhotos: z.boolean(),
  showDishPhoto: z.boolean(),
  /** Optional font-catalog overrides; omitted values inherit the preset. */
  headingFont: z.optional(headingFontSchema),
  bodyFont: z.optional(bodyFontSchema),
  knobs: z.optional(qmKnobsSchema),
  variants: z.optional(qmVariantsSchema),
});

export type QmTenantThemeEditableConfig = z.infer<typeof qmTenantThemeEditableSchema>;

/** A tenant's normalized choices. Tenants without a KV entry fall back to `DEFAULT_TEMPLATE`. */
export interface QmTenantThemeConfig extends Omit<QmTenantThemeEditableConfig, "template"> {
  template: QmTemplateName;
  /** Set while the branch's effective plan is Basic: the public menu then renders `qmenut` and
   *  the stored custom theme stays untouched for a re-upgrade. Missing = not Basic. */
  plan?: "basic";
}

/** Everything the engine and the web need to render a theme: the preset merged with the overrides. */
export interface QmDesign {
  knobs: QmKnobs;
  variants: QmVariants;
  fonts: { heading: QmFontId; body: QmFontId; mono?: QmFontId };
  primary?: string;
  secondary?: string;
}

/** The theme fields the engine reads; every other field is optional. */
export type QmThemeInput = Pick<QmTenantThemeConfig, "template"> &
  Partial<Pick<QmTenantThemeConfig, "primary" | "secondary" | "headingFont" | "bodyFont" | "knobs" | "variants">>;

export function resolveQmDesign(theme: QmThemeInput): QmDesign {
  const preset = getPreset(theme.template);

  return {
    knobs: { ...preset.knobs, ...theme.knobs },
    variants: { ...preset.variants, ...theme.variants },
    fonts: {
      heading: theme.headingFont ?? preset.fonts.heading,
      body: theme.bodyFont ?? preset.fonts.body,
      mono: preset.fonts.mono,
    },
    primary: preset.fixedColors?.primary ?? theme.primary,
    secondary: preset.fixedColors?.secondary ?? theme.secondary,
  };
}

export const QM_THEME_PREVIEW_READY = "qmenut.theme-preview.ready" as const;
export const QM_THEME_PREVIEW_UPDATE = "qmenut.theme-preview.update" as const;
export const QM_THEME_PREVIEW_VERSION = 1 as const;
export const QM_THEME_PREVIEW_SEARCH_PARAM = "themePreview" as const;
export const QM_THEME_PREVIEW_SEARCH_VALUE = "admin" as const;

export interface QmThemePreviewReadyMessage {
  type: typeof QM_THEME_PREVIEW_READY;
  version: typeof QM_THEME_PREVIEW_VERSION;
}

const themePreviewUpdateMessageSchema = z.object({
  type: z.literal(QM_THEME_PREVIEW_UPDATE),
  version: z.literal(QM_THEME_PREVIEW_VERSION),
  payload: z.extend(qmTenantThemeEditableSchema, { restaurantName: z.optional(restaurantNameSchema) }),
});

export type QmThemePreviewUpdateMessage = z.infer<typeof themePreviewUpdateMessageSchema>;
export type QmThemePreviewPayload = QmThemePreviewUpdateMessage["payload"];

export const DEFAULT_TEMPLATE = "her" satisfies QmTemplateName;

export const DEFAULT_TENANT_COLORS = {
  primary: "#A23A28",
  secondary: "#3F7A4B",
} as const;

function isColor(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function colorOrDefault(value: unknown, fallback: string): string {
  return isColor(value) ? value : fallback;
}

/** A preset without a featured photo (`minimal`) starts with menu photos off. */
export function presetShowsPhotos(template: QmTemplateName): boolean {
  return getPreset(template).variants.featured !== "minimal";
}

export function buildDefaultTenantThemeConfig(template: QmTemplateName = DEFAULT_TEMPLATE): QmTenantThemeConfig {
  const preset = getPreset(template);

  return {
    template,
    primary: preset.fixedColors?.primary ?? DEFAULT_TENANT_COLORS.primary,
    secondary: preset.fixedColors?.secondary ?? DEFAULT_TENANT_COLORS.secondary,
    showMenuPhotos: presetShowsPhotos(template),
    showDishPhoto: presetShowsPhotos(template),
  };
}

/** `signal` nav is the fixed QMenut look: never kept as a tenant override. */
const TENANT_VARIANT_VALUES = { ...QM_VARIANT_VALUES, nav: QM_VARIANT_VALUES.nav.filter((nav) => nav !== "signal") };

/** Keeps valid overrides that differ from the preset, so tuning a preset still reaches the tenant. */
function pickOverrides<T extends Record<string, string>>({
  raw,
  allowed,
  preset,
}: {
  raw: unknown;
  allowed: Record<keyof T, readonly string[]>;
  preset: T;
}): Partial<T> | undefined {
  if (raw === null || typeof raw !== "object") return undefined;

  const stored: [string, unknown][] = Object.entries(raw);
  const entries = stored.filter(
    ([key, value]) =>
      typeof value === "string" && Object.hasOwn(allowed, key) && allowed[key].includes(value) && preset[key] !== value,
  );
  // eslint-disable-next-line typescript/no-unsafe-type-assertion -- filtered to the allowed keys and values
  return entries.length > 0 ? (Object.fromEntries(entries) as Partial<T>) : undefined;
}

/**
 * Narrows a parsed KV JSON value into the tenant's choices. Older entries that stored a full
 * template snapshot keep resolving: every field that is not a choice is ignored. Unknown/invalid
 * input returns the default.
 */
export function resolveTenantThemeConfig(
  raw: unknown,
  fallbackTemplate: QmTemplateName = DEFAULT_TEMPLATE,
): QmTenantThemeConfig {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return buildDefaultTenantThemeConfig(fallbackTemplate);
  }

  const candidate: Record<string, unknown> = { ...raw };
  if (!isQmTemplateName(candidate.template)) {
    return buildDefaultTenantThemeConfig(fallbackTemplate);
  }

  const template = candidate.template;
  const preset: QmPreset = getPreset(template);
  const showPresetPhotos = presetShowsPhotos(template);

  return {
    template,
    primary: preset.fixedColors?.primary ?? colorOrDefault(candidate.primary, DEFAULT_TENANT_COLORS.primary),
    secondary: preset.fixedColors?.secondary ?? colorOrDefault(candidate.secondary, DEFAULT_TENANT_COLORS.secondary),
    tagline: typeof candidate.tagline === "string" ? candidate.tagline : undefined,
    showMenuPhotos: typeof candidate.showMenuPhotos === "boolean" ? candidate.showMenuPhotos : showPresetPhotos,
    showDishPhoto: typeof candidate.showDishPhoto === "boolean" ? candidate.showDishPhoto : showPresetPhotos,
    headingFont: isHeadingFontId(candidate.headingFont) ? candidate.headingFont : undefined,
    bodyFont: isBodyFontId(candidate.bodyFont) ? candidate.bodyFont : undefined,
    knobs: pickOverrides({ raw: candidate.knobs, allowed: QM_KNOB_VALUES, preset: preset.knobs }),
    variants: pickOverrides({ raw: candidate.variants, allowed: TENANT_VARIANT_VALUES, preset: preset.variants }),
    plan: candidate.plan === "basic" ? "basic" : undefined,
  };
}

/** The theme the public menu actually renders. Basic branches get the fixed `qmenut` look, so the
 *  stored fonts, colors and photo flags never leak in. */
export function resolvePublicTenantTheme(theme: QmTenantThemeConfig): QmTenantThemeConfig {
  return theme.plan === "basic"
    ? { ...buildDefaultTenantThemeConfig("qmenut"), plan: "basic", showMenuPhotos: false, showDishPhoto: false }
    : theme;
}

export function createThemePreviewReadyMessage(): QmThemePreviewReadyMessage {
  return { type: QM_THEME_PREVIEW_READY, version: QM_THEME_PREVIEW_VERSION };
}

export function createThemePreviewUpdateMessage(payload: QmThemePreviewPayload): QmThemePreviewUpdateMessage {
  return { type: QM_THEME_PREVIEW_UPDATE, version: QM_THEME_PREVIEW_VERSION, payload };
}

export function isThemePreviewReadyMessage(value: unknown): value is QmThemePreviewReadyMessage {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;

  const candidate = value as Partial<QmThemePreviewReadyMessage>;
  return candidate.type === QM_THEME_PREVIEW_READY && candidate.version === QM_THEME_PREVIEW_VERSION;
}

export function parseThemePreviewUpdateMessage(value: unknown): QmThemePreviewPayload | null {
  const parsed = themePreviewUpdateMessageSchema.safeParse(value);
  return parsed.success ? parsed.data.payload : null;
}
