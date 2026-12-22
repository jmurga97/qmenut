import { QmNavBar } from "@qmenut/ui/components/qm-nav-bar/react";
import { QmTab } from "@qmenut/ui/components/qm-tab/react";
import { Calendar, Gift, Phone, ShoppingBag, Sparkles, Tag, UtensilsCrossed } from "@qmenut/ui/icons";
import { Link, useNavigate, useRouter, useRouterState, useSearch } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { track } from "~/lib/analytics/posthog";
import { useCart } from "~/shared/ordering/cart-state";

const NAV_ICON_SIZE = 19;
const NAV_ICON_STROKE_WIDTH = 1.9;

interface PublicBottomNavProps {
  showHighlights: boolean;
  showLoyalty: boolean;
  showReservations: boolean;
  showClub: boolean;
}

const TABS = [
  { value: "/", to: "/{-$locale}", id: "/{-$locale}/", Icon: UtensilsCrossed, label: "common.navigation.menu" },
  {
    value: "/destacados",
    to: "/{-$locale}/destacados",
    id: "/{-$locale}/destacados",
    Icon: Tag,
    label: "common.navigation.destacados",
    feature: "showHighlights",
  },
  {
    value: "/reservar",
    to: "/{-$locale}/reservar",
    id: "/{-$locale}/reservar",
    Icon: Calendar,
    label: "common.navigation.reservations",
    feature: "showReservations",
  },
  {
    value: "/contacto",
    to: "/{-$locale}/contacto",
    id: "/{-$locale}/contacto",
    Icon: Phone,
    label: "common.navigation.contact",
  },
  {
    value: "/puntos",
    to: "/{-$locale}/puntos",
    id: "/{-$locale}/puntos",
    Icon: Gift,
    label: "common.navigation.loyalty",
    feature: "showLoyalty",
  },
  {
    value: "/club",
    to: "/{-$locale}/club",
    id: "/{-$locale}/club/",
    Icon: Sparkles,
    label: "common.navigation.club",
    feature: "showClub",
  },
] as const;

export function PublicBottomNav(props: PublicBottomNavProps) {
  const navigate = useNavigate();
  const router = useRouter();
  const search = useSearch({ from: "/{-$locale}" });
  const { t } = useTranslation();
  const { dishes, count, locale } = useCart();
  // Matched by route id (not pathname) so the active tab is correct regardless of
  // whether a locale prefix (e.g. "/en") is present in the URL.
  const routeId = useRouterState({ select: (state) => state.matches.at(-1)?.routeId });
  const tabs = TABS.filter((tab) => !("feature" in tab) || props[tab.feature]);
  // With ordering on, the cart sits in the middle of the bar; the extra tab of an odd count goes left.
  const notched = dishes.size > 0;
  const half = Math.ceil(tabs.length / 2);

  return (
    <QmNavBar aria-label={t("common.primaryNavigationLabel")} notched={notched}>
      {tabs.map(({ value, to, id, Icon, label }, index) => {
        const preload =
          id === "/{-$locale}/" ? undefined : () => void router.preloadRoute({ to, params: (prev) => prev, search });
        return (
          <QmTab
            key={value}
            slot={notched && index >= half ? "end" : undefined}
            value={value}
            active={routeId === id}
            onPointerEnter={preload}
            onFocus={preload}
            onTouchStart={preload}
            href={router.buildLocation({ to, params: (prev) => prev }).href}
            onQmSelect={() => void navigate({ to, params: (prev) => prev, search })}
          >
            <Icon slot="icon" size={NAV_ICON_SIZE} strokeWidth={NAV_ICON_STROKE_WIDTH} />
            {t(label)}
          </QmTab>
        );
      })}
      {notched ? (
        <Link
          slot="center"
          className="nav-cart"
          to="/{-$locale}/pedido"
          params={{ locale }}
          aria-label={count ? `${t("order.view")} · ${count}` : t("order.view")}
          onClick={() => track("cart_opened")}
        >
          <ShoppingBag size={22} strokeWidth={2} />
          {count ? (
            <span key={count} className="add-count">
              {count}
            </span>
          ) : null}
        </Link>
      ) : null}
    </QmNavBar>
  );
}
