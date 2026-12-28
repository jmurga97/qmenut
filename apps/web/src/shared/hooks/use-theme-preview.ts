import {
  createThemePreviewReadyMessage,
  parseThemePreviewUpdateMessage,
  resolveTenantThemeConfig,
} from "@qmenut/ui/theme/tenant-theme-config";
import { useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { isDevelopmentMenuHost, isLocalMenuHost } from "~/lib/env";

import type { QmTenantThemeConfig } from "@qmenut/ui/theme/tenant-theme-config";

/** The admin theme editor is the only parent allowed to drive the preview. A build without
 *  `VITE_ADMIN_ORIGIN` still answers the right admin from the host (local, dev, or prod). */
function getParentOrigin(): string {
  if (import.meta.env.VITE_ADMIN_ORIGIN) return import.meta.env.VITE_ADMIN_ORIGIN;
  const { hostname } = window.location;
  if (import.meta.env.DEV || isLocalMenuHost(hostname)) return "http://localhost:5174";
  return isDevelopmentMenuHost(hostname) ? "https://admin.dev.qmenut.app" : "https://admin.qmenut.app";
}

export function useThemePreview(persistedTheme: QmTenantThemeConfig): {
  theme: QmTenantThemeConfig;
  restaurantName?: string;
} {
  const previewEnabled = useSearch({
    from: "/{-$locale}",
    select: (search) => search.themePreview === "admin",
  });
  const [previewTheme, setPreviewTheme] = useState(persistedTheme);
  const [restaurantName, setRestaurantName] = useState<string>();

  useEffect(() => {
    if (!previewEnabled || window.parent === window) return;

    const allowedOrigin = getParentOrigin();

    function handleMessage(event: MessageEvent<unknown>) {
      if (event.origin !== allowedOrigin) return;
      if (!Object.is(event.source, window.parent)) return;

      const draft = parseThemePreviewUpdateMessage(event.data);
      if (!draft) return;

      const { restaurantName: name, ...theme } = draft;
      setPreviewTheme(resolveTenantThemeConfig(theme));
      setRestaurantName(name);
    }

    window.addEventListener("message", handleMessage);
    window.parent.postMessage(createThemePreviewReadyMessage(), allowedOrigin);

    return () => window.removeEventListener("message", handleMessage);
  }, [previewEnabled]);

  return previewEnabled ? { theme: previewTheme, restaurantName } : { theme: persistedTheme };
}
