import { useRouteContext, useSearch } from "@tanstack/react-router";

import { TEMPLATE_PREVIEW } from "~/lib/env";

import type { PublicTenant } from "~/shared/types/public-tenant";

interface TemplateSelectionState {
  template: PublicTenant["template"];
}

export function useTemplateSelection(tenant: PublicTenant | null): TemplateSelectionState {
  // The dev-only `?template=` override (see the `{-$locale}` layout route and
  // `DevTemplateSwitcher`) takes priority over the tenant's own template when present.
  const devTemplate = useRouteContext({ from: "/{-$locale}", select: (context) => context.devTemplate });

  return {
    template: devTemplate ?? tenant?.template ?? "her",
  };
}

/** The preset picker: on for local dev and the development Worker, off inside theme-preview iframes. */
export function useTemplatePreview(): boolean {
  const themePreview = useSearch({ strict: false, select: (search) => search.themePreview !== undefined });
  return TEMPLATE_PREVIEW && !themePreview;
}
