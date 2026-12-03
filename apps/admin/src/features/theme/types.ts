import { isBodyFontId, isHeadingFontId, QM_FONT_CATALOG, QM_FONT_IDS } from "@qmenut/ui/theme/font-catalog";
import { TEMPLATES } from "@qmenut/ui/theme/presets";
import {
  DEFAULT_TEMPLATE,
  DEFAULT_TENANT_COLORS,
  QM_HEX_COLOR_PATTERN,
  qmTenantThemeEditableSchema,
} from "@qmenut/ui/theme/tenant-theme-config";
import { z } from "zod";
import { extend } from "zod/mini";

import { i18n } from "~/lib/i18n";

import type { QmFontId } from "@qmenut/ui/theme/font-catalog";

const TEMPLATE_IDS = ["tapas", "fine", "cafe", "fast", "her"] as const;
const TEMPLATE_LABELS = {
  tapas: i18n.t("theme___Bar de tapas"),
  fine: i18n.t("theme___Alta cocina"),
  cafe: i18n.t("theme___Cafetería"),
  fast: i18n.t("theme___Comida rápida"),
  her: i18n.t("theme___Herencia"),
} as const;
export const THEME_OPTIONS = TEMPLATE_IDS.map((id) => ({ id, label: TEMPLATE_LABELS[id] }));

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
const { headingFont, bodyFont } = qmTenantThemeEditableSchema.shape;

/** The shared editable schema, with the `"template"` font sentinel, `""` tagline and translated messages. */
export const themeFormSchema = extend(qmTenantThemeEditableSchema, {
  primary: colorSchema,
  secondary: colorSchema,
  tagline: z.string().trim().max(120, i18n.t("theme___Máximo 120 caracteres")),
  headingFont: z.literal(THEME_TEMPLATE_FONT_ID).or(headingFont.def.innerType),
  bodyFont: z.literal(THEME_TEMPLATE_FONT_ID).or(bodyFont.def.innerType),
});

/** Defaults derived from a template's preset so the photo flags match what the public menu shows. */
export function defaultThemeFormValues(template: ThemeFormValues["template"] = DEFAULT_TEMPLATE): ThemeFormValues {
  const showPresetPhotos = TEMPLATES[template].photoMode !== "none";
  return {
    template,
    primary: DEFAULT_TENANT_COLORS.primary,
    secondary: DEFAULT_TENANT_COLORS.secondary,
    tagline: "",
    showMenuPhotos: showPresetPhotos,
    showDishPhoto: showPresetPhotos,
    headingFont: THEME_TEMPLATE_FONT_ID,
    bodyFont: THEME_TEMPLATE_FONT_ID,
  };
}
export type ThemeFormValues = z.infer<typeof themeFormSchema>;
