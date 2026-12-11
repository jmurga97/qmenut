import { priceLine } from "@qmenut/db/domain/ordering";
import { QmCartBar } from "@qmenut/ui/components/qm-cart-bar/react";
import { QmQuantity } from "@qmenut/ui/components/qm-quantity/react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { track } from "~/lib/analytics/posthog";

import { CartContext, useCart, useCartState } from "./cart-state";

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
      <QmCartBar count={count} label={t("order.view")} amount={format(total)} />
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
  const direct = { dishId: id, optionIds: [], extraIds: [], quantity: 1 };
  return (
    <div className="dish-action">
      {children}
      <button
        className="add-dish"
        type="button"
        disabled={cart.lines.length >= 30}
        aria-label={`${t("order.add")} · ${dish.name}`}
        onClick={(e) => (priceLine(dish, direct) ? cart.add(direct, source) : open(e.currentTarget))}
      >
        +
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
