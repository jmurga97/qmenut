import { QmCartBar } from "@qmenut/ui/components/qm-cart-bar/react";
import { QmQuantity } from "@qmenut/ui/components/qm-quantity/react";
import { Clock, Plus, ShoppingBag } from "@qmenut/ui/icons";
import { Link, useRouterState } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { track } from "~/lib/analytics/posthog";

import { CartContext, statusKey, useActiveOrder, useCart, useCartState } from "./cart-state";

import "./ordering.css";
import type { ReactNode } from "react";

export function CartProvider({ children }: { children: ReactNode }) {
  const value = useCartState();
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
export function CartBar() {
  const { count, total, format, locale } = useCart();
  const { t } = useTranslation();
  const route = useRouterState({ select: (s) => s.matches.at(-1)?.routeId });
  if (!count || route?.includes("/pedido")) return null;
  return (
    <Link className="cart-bar" to="/{-$locale}/pedido" params={{ locale }} onClick={() => track("cart_opened")}>
      <QmCartBar count={count} label={t("order.view")} amount={format(total)}>
        <ShoppingBag slot="icon" size={18} />
      </QmCartBar>
    </Link>
  );
}
/** The order in progress, one tap away from every page but its own. */
export function OrderBar() {
  const order = useActiveOrder();
  const { locale, branch, effectiveLocale } = useCart();
  const { t } = useTranslation();
  const route = useRouterState({ select: (s) => s.matches.at(-1)?.routeId });
  if (!order || route?.includes("/pedido")) return null;
  const time = new Intl.DateTimeFormat(effectiveLocale, {
    timeZone: branch?.timeZone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(order.pickupAt);
  const label = t(statusKey(order));
  const number = order.number ? `#${order.number}` : "";
  return (
    <Link
      className="cart-bar order-bar"
      data-ready={order.status === "ready" || undefined}
      to="/{-$locale}/pedido/$token"
      params={{ locale, token: order.token }}
      aria-label={`${t("order.order")} ${number} · ${label} · ${time}`}
    >
      <QmCartBar count={number} label={label} amount={time}>
        <Clock slot="icon" size={18} />
      </QmCartBar>
    </Link>
  );
}
export function DishAction({
  id,
  source,
  open,
  children,
}: {
  id: string;
  source: string;
  open: (el: HTMLButtonElement) => void;
  children: ReactNode;
}) {
  const cart = useCart();
  const dish = cart.dishes.get(id);
  const { t } = useTranslation();
  if (!dish) return children;
  // Like Uber/Glovo: only a dish with nothing to choose goes straight in; anything else opens the sheet.
  const direct = dish.variantGroups.length === 0 && dish.extras.length === 0;
  let inCart = 0;
  for (const l of cart.items) if (l.dishId === id) inCart += l.quantity;
  // Icon or word comes from the theme's `order` variant (--qm-order-*-display); the name stays in aria-label.
  return (
    <div className="dish-action">
      {children}
      <button
        className="add-dish"
        type="button"
        disabled={cart.lines.length >= 30}
        aria-label={`${t("order.add")} · ${dish.name}`}
        onClick={(e) =>
          direct ? cart.add({ dishId: id, optionIds: [], extraIds: [], quantity: 1 }, source) : open(e.currentTarget)
        }
      >
        <Plus className="order-icon" size={18} strokeWidth={2.25} />
        <span className="order-label">
          {t("order.add")}
          {inCart > 0 && ` · ${inCart}`}
        </span>
        {inCart > 0 && (
          <span key={inCart} className="add-count">
            {inCart}
          </span>
        )}
      </button>
    </div>
  );
}
export function Quantity({ quantity, set }: { quantity: number; set: (n: number) => void }) {
  const { t } = useTranslation();
  return (
    <QmQuantity
      quantity={quantity}
      decreaseLabel={t("order.less")}
      increaseLabel={t("order.more")}
      onQmChange={(e) => set(e.detail.quantity)}
    />
  );
}
