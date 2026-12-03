import { buildQmThemeVars } from "@qmenut/ui/theme/apply-theme";
import { useEffect, useMemo } from "react";

import { PublicBottomNav } from "~/shared/components/public-bottom-nav";
import { FONT_CSS_URLS, resolveTenantFontIds } from "~/shared/fonts/font-css";

import type { QmFontId } from "@qmenut/ui/theme/font-catalog";
import type { QmTemplateName } from "@qmenut/ui/theme/presets";
import type { QmTenantThemeConfig } from "@qmenut/ui/theme/tenant-theme-config";
import type { ReactNode } from "react";
import type { PublicTenant } from "~/shared/types/public-tenant";

interface PublicPageShellProps {
  children: ReactNode;
  template: QmTemplateName;
  tenant: PublicTenant;
  theme: QmTenantThemeConfig;
}

export function PublicPageShell({ children, template, tenant, theme }: PublicPageShellProps) {
  // The dev template switcher shows the switched template's stock fonts and photo flags.
  const activeTheme = useMemo(() => (template === theme.template ? theme : { template }), [template, theme]);
  const themeVars = useMemo(
    () => buildQmThemeVars({ ...activeTheme, primary: tenant.primary, secondary: tenant.secondary }),
    [activeTheme, tenant.primary, tenant.secondary],
  );

  const fontIds = useMemo(() => {
    const { heading, body, mono } = resolveTenantFontIds(activeTheme);

    return [...new Set([heading, body, mono ?? body])] as QmFontId[];
  }, [activeTheme]);

  useEffect(() => {
    for (const fontId of fontIds) {
      const href = FONT_CSS_URLS[fontId];
      const absoluteHref = new URL(href, document.baseURI).href;
      const alreadyLoaded =
        document.querySelector(`#qm-font-${fontId}`) !== null ||
        [...document.head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].some(
          (link) => link.href === absoluteHref,
        );

      if (alreadyLoaded) {
        continue;
      }

      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = href;
      // Cloudflare's worker DOM types expose a narrower `append` overload than the browser DOM.
      // eslint-disable-next-line unicorn/prefer-dom-node-append -- appendChild is correctly typed in the worker build.
      document.head.appendChild(link);
    }
  }, [fontIds]);

  return (
    <div className="home-shell" data-template={template} style={themeVars}>
      <div className="home-column">
        {children}
        <PublicBottomNav
          showHighlights={tenant.publicFeatures.highlights}
          showLoyalty={tenant.publicFeatures.loyalty}
          showReservations={tenant.publicFeatures.reservations}
        />
      </div>
    </div>
  );
}
