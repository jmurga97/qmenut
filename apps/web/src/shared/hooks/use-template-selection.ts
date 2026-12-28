import { useRouteContext, useSearch } from "@tanstack/react-router";

import { useTenantContext } from "~/shared/hooks/use-tenant-context";

import type { PublicTenant } from "~/shared/types/public-tenant";

interface TemplateSelectionState {
  template: PublicTenant["template"];
}

export function useTemplateSelection(tenant: PublicTenant | null): TemplateSelectionState {
  // The `?template=` preview override (see the `{-$locale}` layout route and
  // `DevTemplateSelect`) takes priority over the tenant's own template when present.
  const devTemplate = useRouteContext({ from: "/{-$locale}", select: (context) => context.devTemplate });

  return {
    template: devTemplate ?? tenant?.template ?? "her",
  };
}

/** The preset picker: on for local dev and the development Worker, off inside theme-preview iframes. */
export function useTemplatePreview(): boolean {
  const { templatePreview } = useTenantContext();
  const themePreview = useSearch({ strict: false, select: (search) => search.themePreview !== undefined });
  return templatePreview && !themePreview;
}
