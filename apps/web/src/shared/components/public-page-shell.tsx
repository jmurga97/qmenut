import { buildQmThemeVars } from "@qmenut/ui/theme/apply-theme";
import { useEffect, useMemo } from "react";

import { PublicBottomNav } from "~/shared/components/public-bottom-nav";
import { FONT_CSS_URLS } from "~/shared/fonts/font-css";

import type { QmTemplateName } from "@qmenut/ui/theme/presets";
import type { QmDesign, QmThemeInput } from "@qmenut/ui/theme/tenant-theme-config";
import type { ReactNode } from "react";
import type { PublicTenant } from "~/shared/types/public-tenant";

interface PublicPageShellProps {
  children: ReactNode;
  design: QmDesign;
  template: QmTemplateName;
  tenant: PublicTenant;
  /** The theme on screen: the tenant's, or a dev-switched preset. */
  theme: QmThemeInput;
}

export function PublicPageShell({ children, design, template, tenant, theme }: PublicPageShellProps) {
  const themeVars = useMemo(
    () => buildQmThemeVars({ ...theme, primary: tenant.primary, secondary: tenant.secondary }),
    [theme, tenant.primary, tenant.secondary],
  );
  const fontIds = useMemo(
    () => [...new Set(Object.values(design.fonts).filter((fontId) => fontId !== undefined))],
    [design.fonts],
  );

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
          showClub={tenant.publicFeatures.club}
        />
      </div>
    </div>
  );
}
