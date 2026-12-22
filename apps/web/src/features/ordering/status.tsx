import { reportedAmount, reportedMethodNames } from "@qmenut/db/domain/ordering";
import { QmCartLine } from "@qmenut/ui/components/qm-cart-line/react";
import { QmOrderStatus } from "@qmenut/ui/components/qm-order-status/react";
import { CreditCard, Phone, X } from "@qmenut/ui/icons";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";

import { track } from "~/lib/analytics/posthog";
import { useAppTrpc } from "~/shared/hooks/use-app-trpc";
import {
  handedOver,
  ongoing,
  saveLocal,
  statusKey,
  useCart,
  useLocal,
  useSavedOrders,
} from "~/shared/ordering/cart-state";

import type { ReportedKind } from "@qmenut/db/domain/ordering";
import type { Handed } from "~/shared/ordering/cart-state";

type AmountInput = { total: number; currency: string; vesRate: string | null };
/** What happened to a card payment: held until staff accept, captured, refunded, or never taken. */
function money(order: { status: string; paid: boolean; refunded: boolean }) {
  if (order.status === "received") return "held";
  if (order.refunded) return "refunded";
  return order.paid ? "paid" : "none";
}

export function OrderStatus() {
  const { token } = useParams({ from: "/{-$locale}/pedido/$token" });
  const { host, branch, key, locale, items, format, effectiveLocale } = useCart();
  const { t } = useTranslation();
  const trpc = useAppTrpc();
  const navigate = useNavigate();
  const handed = useLocal<Handed | null>(handedOver(key), null);
  const mine = handed?.token === token ? handed : null;
  const { forget } = useSavedOrders();
  const query = useQuery(
    trpc.ordering.get.queryOptions(
      { host, token },
      {
        retry: false,
        // The nav's active-order poll may have cached an older status of this same order.
        refetchOnMount: "always",
        refetchInterval: (q) => (q.state.data && ongoing.includes(q.state.data.status) ? 10_000 : false),
      },
    ),
  );
  const cancel = useMutation(trpc.ordering.cancel.mutationOptions());
  const order = query.data;
  const paid = Boolean(mine && order && order.status !== "awaiting_payment");
  useEffect(() => {
    if (!paid) return;
    saveLocal(handedOver(key), null);
    track("order_sent", { payment_option: "online" });
  }, [key, paid]);
  function cancelOrder(paymentOption: string) {
    if (!window.confirm(t(`order.cancelConfirm.${paymentOption}`))) return;
    cancel.mutate({ host, token }, { onSettled: () => void query.refetch() });
  }
  /** Drops the unpaid order and gives its dishes back to the cart, unless the payment went through meanwhile. */
  function discard() {
    cancel.mutate(
      { host, token },
      {
        onSettled: () =>
          void query.refetch().then((result) => {
            if (result.error?.data?.code !== "NOT_FOUND") return;
            forget(token);
            if (mine) {
              saveLocal(key, [...items, ...mine.items].slice(0, 30));
              saveLocal(handedOver(key), null);
            }
            void navigate({ to: "/{-$locale}/pedido", params: { locale }, replace: true });
          }),
      },
    );
  }
  if (!order) return <p role="status">{query.isPending ? "…" : t("order.error")}</p>;
  const time = new Intl.DateTimeFormat(effectiveLocale, {
    timeZone: branch?.timeZone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(order.pickupAt);
  return (
    <div className="pickup-stack">
      <QmOrderStatus
        number={order.number ?? 0}
        label={t(statusKey(order))}
        time={time}
        steps={ongoing.slice(1).includes(order.status) ? ongoing.slice(1).map((s) => t(`order.${s}`)) : []}
      >
        <strong>{branch?.name}</strong>
        <div>{branch?.address}</div>
      </QmOrderStatus>
      <div className="pickup-lines">
        {order.lines.map((line) => (
          <QmCartLine
            key={line.position}
            name={`${line.quantity} × ${line.name}`}
            amount={format(line.lineTotal)}
            choices={line.choices.map((c) => c.option).join(" · ")}
          />
        ))}
      </div>
      <div className="pickup-row pickup-summary">
        {t("order.total")}
        <strong>{format(order.total)}</strong>
      </div>
      {order.paymentOption === "online" && order.status !== "awaiting_payment" && (
        <p role="status">{t(`order.money.${money(order)}`, { amount: format(order.total) })}</p>
      )}
      {order.checkoutUrl && (
        <>
          <a className="order-action order-action--boxed" href={order.checkoutUrl}>
            <CreditCard className="order-icon" size={18} />
            <span className="order-label">{t("order.resume")}</span>
          </a>
          <button type="button" className="order-action" disabled={cancel.isPending} onClick={discard}>
            <X className="order-icon" size={18} />
            {t("order.discard")}
          </button>
        </>
      )}
      {order.paymentMethod && (
        <ReportedSummary order={{ ...order, paymentMethod: order.paymentMethod }} locale={effectiveLocale} />
      )}
      {order.status === "received" && (
        <button
          type="button"
          className="order-action"
          disabled={cancel.isPending}
          onClick={() => cancelOrder(order.paymentOption)}
        >
          <X className="order-icon" size={18} />
          {t("order.cancel")}
        </button>
      )}
      {cancel.isError && <p role="alert">{t("order.error")}</p>}
      {branch?.phone && (
        <a className="order-action order-action--boxed" href={`tel:${branch.phone}`}>
          <Phone className="order-icon" size={18} />
          <span className="order-label">
            {t("order.call")} · {branch.phone}
          </span>
        </a>
      )}
    </div>
  );
}
function ReportedSummary({
  order,
  locale,
}: {
  order: { paymentMethod: ReportedKind; paymentReference: string | null; status: string } & AmountInput;
  locale: string;
}) {
  const { t } = useTranslation();
  const due = reportedAmount({ kind: order.paymentMethod, ...order, rate: order.vesRate });
  const amount =
    due && new Intl.NumberFormat(locale, { style: "currency", currency: due.currency }).format(due.amount / 100);
  return (
    <div>
      <div className="pickup-row">
        <span>
          {reportedMethodNames[order.paymentMethod]} · {t(`order.reported.reference.${order.paymentMethod}`)}:{" "}
          {order.paymentReference}
        </span>
        {amount}
      </div>
      {order.status === "received" && <p role="status">{t("order.reported.checking")}</p>}
    </div>
  );
}
export function SimulatedPayment() {
  const { order: token } = useSearch({ from: "/{-$locale}/pedido/pago-simulado" });
  const { host, locale } = useCart();
  const trpc = useAppTrpc();
  const navigate = useNavigate();
  // Like Stripe's success_url and cancel_url, both outcomes land on the order's status page.
  const back = () => navigate({ to: "/{-$locale}/pedido/$token", params: { locale, token }, replace: true });
  const mutation = useMutation(trpc.ordering.devCompletePayment.mutationOptions({ onSuccess: back }));
  if (!host.split(":")[0].endsWith(".localhost")) return null;
  return (
    <div className="pickup-stack">
      <h1>Pago simulado</h1>
      {[true, false].map((success) => (
        <button
          type="button"
          key={String(success)}
          disabled={mutation.isPending}
          onClick={() => (success ? mutation.mutate({ host, token }) : void back())}
        >
          {success ? "Pagar" : "Fallar"}
        </button>
      ))}
    </div>
  );
}
