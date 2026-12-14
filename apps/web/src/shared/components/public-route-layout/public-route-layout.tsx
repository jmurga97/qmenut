import { resolveQmDesign } from "@qmenut/ui/theme/tenant-theme-config";
import { useRouterState } from "@tanstack/react-router";
import { useMemo, useRef } from "react";

import { PublicPageShell } from "~/shared/components/public-page-shell";
import { PublicRouteContentTransition } from "~/shared/components/public-route-layout/public-route-content-transition";
import { PublicRouteHeader } from "~/shared/components/public-route-layout/public-route-header";
import { PublicRouteLayoutContext } from "~/shared/components/public-route-layout/public-route-layout-context";
import { TenantNotFound } from "~/shared/components/tenant-not-found";
import { usePublicCurrency } from "~/shared/hooks/use-public-currency";
import { usePublicTenant } from "~/shared/hooks/use-public-tenant";
import { useTemplateSelection } from "~/shared/hooks/use-template-selection";
import { useTenantContext } from "~/shared/hooks/use-tenant-context";
import { useThemePreview } from "~/shared/hooks/use-theme-preview";
import { CartBar, CartProvider, OrderBar } from "~/shared/ordering/cart";

import type { ComponentType, ReactNode } from "react";

export function PublicRouteLayout({
  contentProvider: ContentProvider,
}: {
  contentProvider: ComponentType<{ children: ReactNode }>;
}) {
  const { theme: persistedTheme } = useTenantContext();
  const { theme, restaurantName } = useThemePreview(persistedTheme);
  const { tenant: publicTenant } = usePublicTenant(theme);
  const tenant = useMemo(
    () => (publicTenant && restaurantName ? { ...publicTenant, tenantName: restaurantName } : publicTenant),
    [publicTenant, restaurantName],
  );
  const { template } = useTemplateSelection(tenant);
  const routeId = useRouterState({ select: (state) => state.matches.at(-1)?.routeId });
  const isMenuRoute = routeId === "/{-$locale}/";
  // The dev template switcher shows the switched preset with its stock fonts, knobs and photo flags.
  const activeTheme = useMemo(() => (template === theme.template ? theme : { template }), [template, theme]);
  const design = useMemo(() => resolveQmDesign(activeTheme), [activeTheme]);
  const useHeroHeader = isMenuRoute && design.variants.header === "hero";
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const currency = usePublicCurrency({
    sourceCurrency: tenant?.sourceCurrency ?? "USD",
    vesExchangeRate: tenant?.vesExchangeRate ?? null,
    vesPricesEnabled: tenant?.vesPricesEnabled ?? false,
  });
  const layoutContextValue = useMemo(
    () => (tenant ? { ...currency, design, scrollContainerRef, template, tenant, theme } : null),
    [currency, design, template, tenant, theme],
  );

  if (!tenant || !layoutContextValue) {
    return <TenantNotFound />;
  }

  const layout = (
    <PublicPageShell design={design} tenant={tenant} template={template} theme={activeTheme}>
      {useHeroHeader ? <PublicRouteHeader scrollContainerRef={scrollContainerRef} tenant={tenant} /> : null}
      <div className="home-scroll" ref={scrollContainerRef}>
        {useHeroHeader ? null : <PublicRouteHeader scrollContainerRef={scrollContainerRef} tenant={tenant} />}
        <PublicRouteContentTransition />
        <footer className="public-footer">
          <a href="https://qmenut.app">Powered by qmenut.app</a>
        </footer>
      </div>
      <OrderBar />
      <CartBar />
    </PublicPageShell>
  );

  return (
    <PublicRouteLayoutContext.Provider value={layoutContextValue}>
      <CartProvider>
        <ContentProvider>{layout}</ContentProvider>
      </CartProvider>
    </PublicRouteLayoutContext.Provider>
  );
}
