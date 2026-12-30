import { SHOWCASE_PARAM, SHOWCASE_VALUE } from "@qmenut/ui/theme/showcase";
import { QM_THEME_PREVIEW_SEARCH_PARAM, QM_THEME_PREVIEW_SEARCH_VALUE } from "@qmenut/ui/theme/tenant-theme-config";
import { useEffect, useRef } from "react";

/** Handled by server/menu-events.ts, which accepts only the events below. */
export const MENU_EVENTS_PATH = "/menu-events";

export const MENU_EVENTS = [
  "cart_item_added",
  "cart_opened",
  "checkout_started",
  "contact_action_tapped",
  "contact_view",
  "dish_opened",
  "google_reviews_cta_clicked",
  "google_reviews_loaded",
  "highlights_view",
  "language_changed",
  "loyalty_view",
  "menu_category_reached",
  "menu_category_selected",
  "menu_view",
  "offline_retry_clicked",
  "offline_view",
  "promo_opened",
  "pwa_install_card_dismissed",
  "pwa_install_card_shown",
  "pwa_install_prompt_accepted",
  "pwa_install_prompt_dismissed",
  "pwa_installed",
  "reservations_view",
] as const;

export type MenuEvent = (typeof MENU_EVENTS)[number];

interface EventDetails {
  /** Dish, promotion or contact channel. */
  item?: string;
  /** Where it came from: `qr` for the menu, or the block a dish was opened from. */
  source?: string;
}

/** Steps of the ordering funnel count once per page load, so each one reads as visits. */
const FUNNEL = new Set<MenuEvent>(["cart_item_added", "cart_opened", "checkout_started"]);
const reached = new Set<MenuEvent>();

/** Anonymous by design: no cookie, no storage and no identifier, so there is nothing to ask consent for. */
export function track(event: MenuEvent, { item = "", source = "" }: EventDetails = {}): void {
  const search = new URLSearchParams(window.location.search);
  if (
    search.get(QM_THEME_PREVIEW_SEARCH_PARAM) === QM_THEME_PREVIEW_SEARCH_VALUE ||
    search.get(SHOWCASE_PARAM) === SHOWCASE_VALUE ||
    reached.has(event)
  )
    return;
  if (FUNNEL.has(event)) reached.add(event);

  const locale = document.documentElement.lang;
  const mode = window.matchMedia("(display-mode: standalone)").matches ? "standalone" : "browser";
  // A beacon survives leaving the page, as when a guest taps WhatsApp or goes to pay.
  // apps/api's roll-up-analytics.ts reads the values in this order.
  navigator.sendBeacon(MENU_EVENTS_PATH, JSON.stringify([event, item, source, locale, mode]));
}

/** Once per mount, also under StrictMode's double effect. */
export function useTrackPageView(event: MenuEvent, source?: string): void {
  const fired = useRef(false);

  useEffect(() => {
    if (fired.current) return;
    fired.current = true;
    track(event, { source });
  }, [event, source]);
}
