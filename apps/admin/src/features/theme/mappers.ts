import { DEFAULT_TEMPLATE } from "@qmenut/ui/theme/tenant-theme-config";

import { defaultThemeFormValues, THEME_TEMPLATE_FONT_ID, themeFormSchema } from "./types";

import type { ThemeFormValues } from "./types";
import type { QmTenantThemeEditableConfig } from "@qmenut/ui/theme/tenant-theme-config";
import type { RouterOutputs } from "~/lib/trpc";

type ThemeConfig = RouterOutputs["admin"]["theme"]["get"];
export function toThemeFormValues(theme: ThemeConfig): ThemeFormValues {
  const parsed = themeFormSchema.safeParse({
    ...theme,
    tagline: theme?.tagline ?? "",
    headingFont: theme?.headingFont ?? THEME_TEMPLATE_FONT_ID,
    bodyFont: theme?.bodyFont ?? THEME_TEMPLATE_FONT_ID,
    knobs: theme?.knobs ?? {},
    variants: theme?.variants ?? {},
  });
  if (parsed.success) return parsed.data;
  // Fall back to the tenant's own template so the photo flags match its preset (a photo-less
  // template must not default to both photo checkboxes checked). `qmenut` is never editable,
  // so a branch upgrading from it starts from the default template.
  const template = themeFormSchema.shape.template.safeParse(theme?.template);
  return defaultThemeFormValues(template.success ? template.data : DEFAULT_TEMPLATE);
}
type ThemeMapperInput = {
  branchId: string;
  current: ThemeConfig;
  values: ThemeFormValues;
};
export function toThemeInput({ branchId, current, values }: ThemeMapperInput) {
  return {
    branchId,
    config: toThemeDraft({ current, values }),
  };
}

export function toThemeDraft({ values }: Omit<ThemeMapperInput, "branchId">): QmTenantThemeEditableConfig {
  const { bodyFont, headingFont, ...editableValues } = values;

  return {
    ...editableValues,
    tagline: editableValues.tagline || undefined,
    headingFont: headingFont === THEME_TEMPLATE_FONT_ID ? undefined : headingFont,
    bodyFont: bodyFont === THEME_TEMPLATE_FONT_ID ? undefined : bodyFont,
  };
}
