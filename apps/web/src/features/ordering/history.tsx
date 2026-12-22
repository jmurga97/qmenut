import { ArrowRight, ShoppingBag } from "@qmenut/ui/icons";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { useAppTrpc } from "~/shared/hooks/use-app-trpc";
import { ongoing, statusKey, useCart, useSavedOrders } from "~/shared/ordering/cart-state";

import type { SavedOrder } from "~/shared/ordering/cart-state";

/** One saved order as a card: number, pickup day, what was ordered, total and live status. */
function OrderCard({ saved }: { saved: SavedOrder }) {
  const { t } = useTranslation();
  const { host, locale, branch, effectiveLocale, format } = useCart();
  const trpc = useAppTrpc();
  const { data: order, isError } = useQuery(
    trpc.ordering.get.queryOptions(
      { host, token: saved.token },
      {
        retry: false,
        refetchInterval: (q) => (q.state.data && ongoing.includes(q.state.data.status) ? 30_000 : false),
      },
    ),
  );
  // The venue no longer knows this token: nothing to open.
  if (isError) return null;
  const pickupAt = order?.pickupAt ?? saved.pickupAt;
  const number = order?.number ?? saved.number;
  const when = pickupAt
    ? new Intl.DateTimeFormat(effectiveLocale, {
        timeZone: branch?.timeZone,
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }).format(pickupAt)
    : null;
  return (
    <li>
      <Link
        className="order-card"
        data-ongoing={(order && ongoing.includes(order.status)) || undefined}
        to="/{-$locale}/pedido/$token"
        params={{ locale, token: saved.token }}
      >
        <span className="order-card-head">
          <strong>
            {t("order.order")} {number ? `#${number}` : null}
          </strong>
          {order && <span className="order-card-status">{t(statusKey(order))}</span>}
        </span>
        {order && (
          <span className="order-card-lines">{order.lines.map((l) => `${l.quantity} × ${l.name}`).join(" · ")}</span>
        )}
        <span className="order-card-foot">
          <span className="pickup-muted">{when}</span>
          {order && <strong>{format(order.total)}</strong>}
          <ArrowRight className="order-icon" size={18} />
        </span>
      </Link>
    </li>
  );
}

/** The page header already says "Mis pedidos" when the cart is empty: the section only titles itself under a cart. */
export function OrderHistory({ titled }: { titled: boolean }) {
  const { t } = useTranslation();
  const { orders } = useSavedOrders();
  // Under a cart being filled in, an empty history is just noise.
  if (titled && orders.length === 0) return null;
  return (
    <section className="pickup-stack" aria-label={titled ? undefined : t("order.history")}>
      {titled && <h2>{t("order.history")}</h2>}
      {orders.length === 0 ? (
        <div className="order-empty">
          <ShoppingBag size={28} strokeWidth={1.6} />
          <p>{t("order.historyEmpty")}</p>
        </div>
      ) : (
        <ul className="order-cards">
          {orders.map((saved) => (
            <OrderCard key={saved.token} saved={saved} />
          ))}
        </ul>
      )}
    </section>
  );
}
