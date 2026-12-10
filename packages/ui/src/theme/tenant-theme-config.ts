import { z } from "zod/mini";

import { isBodyFontId, isHeadingFontId, QM_FONT_IDS } from "./font-catalog";
import { TEMPLATES } from "./presets";

import type { QmTemplateName, QmTemplatePreset } from "./presets";

/** Templates a tenant can pick; `qmenut` is the fixed Basic-plan look. */
export const qmEditableTemplateSchema = z.enum(
  Object.keys(TEMPLATES).filter((name) => name !== "qmenut") as [Exclude<QmTemplateName, "qmenut">],
);

export const QM_HEX_COLOR_PATTERN = /^#(?:[\dA-Fa-f]{3}|[\dA-Fa-f]{6})$/;

const hexColorSchema = z.string().check(z.trim(), z.regex(QM_HEX_COLOR_PATTERN, "Color hexadecimal no válido"));
const taglineSchema = z.string().check(z.trim(), z.maxLength(120));
const headingFontSchema = z.enum(QM_FONT_IDS).check(z.refine(isHeadingFontId, "La fuente no es válida para títulos"));
const bodyFontSchema = z.enum(QM_FONT_IDS).check(z.refine(isBodyFontId, "La fuente no es válida para el cuerpo"));
const restaurantNameSchema = z.string().check(z.maxLength(80));

/** The tenant's own choices: the only fields written to `TENANT_THEME`. */
export const qmTenantThemeEditableSchema = z.object({
  template: qmEditableTemplateSchema,
  primary: hexColorSchema,
  secondary: hexColorSchema,
  tagline: z.optional(taglineSchema),
  showMenuPhotos: z.boolean(),
  showDishPhoto: z.boolean(),
  /** Optional font-catalog overrides; omitted values inherit the selected template. */
  headingFont: z.optional(headingFontSchema),
  bodyFont: z.optional(bodyFontSchema),
});

export type QmTenantThemeEditableConfig = z.infer<typeof qmTenantThemeEditableSchema>;

/**
 * A tenant's resolved theme: the selected template's preset (always from `TEMPLATES`, never
 * from KV) plus the tenant's choices. `TENANT_THEME[host]` stores only those choices and `plan`.
 * Tenants without a KV entry fall back to `TEMPLATES[DEFAULT_TEMPLATE]`.
 */
export interface QmTenantThemeConfig extends QmTemplatePreset, Omit<QmTenantThemeEditableConfig, "template"> {
  template: QmTemplateName;
  /** Set while the branch's effective plan is Basic: the public menu then renders `qmenut` and
   *  the stored custom theme stays untouched for a re-upgrade. Missing = not Basic. */
  plan?: "basic";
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

function isTemplateName(value: unknown): value is QmTemplateName {
  return typeof value === "string" && Object.hasOwn(TEMPLATES, value);
}

function isColor(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function colorOrDefault(value: unknown, fallback: string): string {
  return isColor(value) ? value : fallback;
}

export function buildDefaultTenantThemeConfig(template: QmTemplateName = DEFAULT_TEMPLATE): QmTenantThemeConfig {
  const preset = TEMPLATES[template];
  const showPresetPhotos = preset.photoMode !== "none";

  return {
    ...preset,
    template,
    primary: preset.fixedColors?.primary ?? DEFAULT_TENANT_COLORS.primary,
    secondary: preset.fixedColors?.secondary ?? DEFAULT_TENANT_COLORS.secondary,
    showMenuPhotos: showPresetPhotos,
    showDishPhoto: showPresetPhotos,
  };
}

/**
 * Narrows a parsed KV JSON value into a usable theme config. Only the tenant's choices and `plan`
 * are read; every preset field comes from the current `TEMPLATES`, so older entries that stored
 * a full preset snapshot pick up preset changes too. Unknown/invalid input returns the default.
 */
export function resolveTenantThemeConfig(
  raw: unknown,
  fallbackTemplate: QmTemplateName = DEFAULT_TEMPLATE,
): QmTenantThemeConfig {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return buildDefaultTenantThemeConfig(fallbackTemplate);
  }

  const candidate = raw as Partial<QmTenantThemeConfig>;
  if (!isTemplateName(candidate.template)) {
    return buildDefaultTenantThemeConfig(fallbackTemplate);
  }

  const base = TEMPLATES[candidate.template];
  const showPresetPhotos = base.photoMode !== "none";

  return {
    ...base,
    template: candidate.template,
    primary: base.fixedColors?.primary ?? colorOrDefault(candidate.primary, DEFAULT_TENANT_COLORS.primary),
    secondary: base.fixedColors?.secondary ?? colorOrDefault(candidate.secondary, DEFAULT_TENANT_COLORS.secondary),
    tagline: typeof candidate.tagline === "string" ? candidate.tagline : undefined,
    showMenuPhotos: typeof candidate.showMenuPhotos === "boolean" ? candidate.showMenuPhotos : showPresetPhotos,
    showDishPhoto: typeof candidate.showDishPhoto === "boolean" ? candidate.showDishPhoto : showPresetPhotos,
    headingFont: isHeadingFontId(candidate.headingFont) ? candidate.headingFont : undefined,
    bodyFont: isBodyFontId(candidate.bodyFont) ? candidate.bodyFont : undefined,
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
