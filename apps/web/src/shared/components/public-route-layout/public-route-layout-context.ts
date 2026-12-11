import { createContext, useContext } from "react";

import type { QmTemplateName } from "@qmenut/ui/theme/presets";
import type { QmDesign, QmTenantThemeConfig } from "@qmenut/ui/theme/tenant-theme-config";
import type { RefObject } from "react";
import type { PublicCurrencyState } from "~/shared/hooks/use-public-currency";
import type { PublicTenant } from "~/shared/types/public-tenant";

export interface PublicRouteLayoutContextValue extends PublicCurrencyState {
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  template: QmTemplateName;
  theme: QmTenantThemeConfig;
  /** The resolved knobs, variants and fonts of the theme on screen (dev template switch included). */
  design: QmDesign;
  tenant: PublicTenant;
}

export const PublicRouteLayoutContext = createContext<PublicRouteLayoutContextValue | null>(null);

export function usePublicRouteLayout(): PublicRouteLayoutContextValue {
  const context = useContext(PublicRouteLayoutContext);

  if (!context) {
    throw new Error("usePublicRouteLayout must be used inside the public route layout");
  }

  return context;
}
