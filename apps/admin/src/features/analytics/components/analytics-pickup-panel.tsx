import { Link } from "@tanstack/react-router";

import { AnalyticsBarList } from "~/features/analytics/components/analytics-bar-list";
import { DetailStat, InlineStat, PeakHours } from "~/features/analytics/components/analytics-stats";
import { formatAnalyticsTrend, formatNullablePercent, getAnalyticsTrend } from "~/features/analytics/services";
import { i18n } from "~/lib/i18n";
import { formatNumber, formatPercent } from "~/shared/services/format";
import { formatMoney } from "~/shared/services/money";

import type { AnalyticsSnapshot } from "../types";

const PAYMENT_LABELS: Record<string, string> = {
  in_person: i18n.t("analytics___Al recoger"),
  online: i18n.t("analytics___Online"),
  reported: i18n.t("analytics___Pago reportado"),
};

type Pickup = NonNullable<AnalyticsSnapshot["current"]["pickup"]>;

/** Guests who reached each step. Visits come from anonymous events, orders from the real ones. */
function PickupFunnel({ loads, pickup }: { loads: number; pickup: Pickup }) {
  const steps = [
    { id: "visits", label: i18n.t("analytics___Visitas a la carta"), value: loads },
    { id: "added", label: i18n.t("analytics___Añadieron un plato"), value: pickup.funnel.added },
    { id: "opened", label: i18n.t("analytics___Abrieron su pedido"), value: pickup.funnel.openedCart },
    { id: "submitted", label: i18n.t("analytics___Pulsaron enviar o pagar"), value: pickup.funnel.submitted },
    { id: "orders", label: i18n.t("analytics___Pedidos recibidos"), value: pickup.orders },
  ];

  return (
    <div className={"analytics-subsection"}>
      <h3>{i18n.t("analytics___De la visita al pedido (estimado)")}</h3>
      <AnalyticsBarList
        items={steps.map((step) => ({
          ...step,
          meta:
            step.id !== "visits" && loads > 0
              ? i18n.t("analytics___{{percent}} de las visitas", { percent: formatPercent(step.value / loads) })
              : undefined,
        }))}
      />
    </div>
  );
}

export function AnalyticsPickupPanel({
  currency,
  pickup,
  snapshot,
}: {
  currency: string;
  pickup: Pickup;
  snapshot: AnalyticsSnapshot;
}) {
  const trendNote = (metric: string) => formatAnalyticsTrend(getAnalyticsTrend(snapshot, metric)).label;
  const { outcomes } = pickup;

  return (
    <section aria-labelledby={"analytics-pickup-title"} className={"admin-card analytics-panel analytics-pickup"}>
      <div className="admin-toolbar">
        <div>
          <h2 id={"analytics-pickup-title"}>{i18n.t("analytics___Pedidos para recoger")}</h2>
          <p className={"analytics-panel-description"}>
            {i18n.t("analytics___Lo que vendes desde la carta y cómo respondes.")}
          </p>
        </div>
        <Link className="admin-link" to={"/pedidos"}>
          {i18n.t("analytics___Ver pedidos →")}
        </Link>
      </div>
      <div className={"analytics-detail-grid analytics-detail-grid--four"}>
        <DetailStat
          label={i18n.t("analytics___Pedidos")}
          note={trendNote("pickup_orders")}
          value={formatNumber(pickup.orders)}
        />
        <DetailStat
          label={i18n.t("analytics___Ventas entregadas")}
          note={trendNote("pickup_sales")}
          value={formatMoney(pickup.sales, currency)}
        />
        <DetailStat
          label={i18n.t("analytics___Ticket medio")}
          note={i18n.t("analytics___Por pedido entregado")}
          value={pickup.averageTicket === null ? "—" : formatMoney(pickup.averageTicket, currency)}
        />
        <DetailStat
          label={i18n.t("analytics___Tiempo hasta aceptar")}
          note={i18n.t("analytics___Mediana; a los 10 min el pedido caduca")}
          value={
            pickup.medianMinutesToAccept === null
              ? "—"
              : i18n.t("analytics___{{count}} min", { count: formatNumber(Math.round(pickup.medianMinutesToAccept)) })
          }
        />
      </div>
      <div className={"analytics-subsection"}>
        <h3>{i18n.t("analytics___Cómo terminaron")}</h3>
        <div className={"analytics-inline-stats analytics-inline-stats--five"}>
          <InlineStat label={i18n.t("analytics___Entregados")} value={formatNumber(outcomes.collected)} />
          <InlineStat label={i18n.t("analytics___No recogidos")} value={formatNumber(outcomes.notCollected)} />
          <InlineStat label={i18n.t("analytics___Cancelados")} value={formatNumber(outcomes.cancelled)} />
          <InlineStat label={i18n.t("analytics___Rechazados")} value={formatNumber(outcomes.rejected)} />
          <InlineStat label={i18n.t("analytics___Sin responder")} value={formatNumber(outcomes.expired)} />
        </div>
      </div>
      <div className={"analytics-grid"}>
        <PickupFunnel loads={snapshot.current.loads} pickup={pickup} />
        <div className={"analytics-subsection"}>
          <h3>{i18n.t("analytics___Platos más pedidos")}</h3>
          <AnalyticsBarList
            items={pickup.topDishes.map((dish) => ({ id: dish.id, label: dish.name ?? "—", value: dish.count }))}
          />
        </div>
        <div className={"analytics-subsection"}>
          <h3>{i18n.t("analytics___Ventas por forma de pago")}</h3>
          <AnalyticsBarList
            items={pickup.salesByPayment.map((payment) => ({
              id: payment.id,
              label: PAYMENT_LABELS[payment.id] ?? payment.id,
              value: payment.count,
              valueLabel: formatMoney(payment.count, currency),
            }))}
          />
        </div>
        <PeakHours hours={pickup.peakHours} unit={i18n.t("analytics___pedidos")} />
      </div>
      <div className={"analytics-subsection"}>
        <h3>{i18n.t("analytics___Compradores")}</h3>
        <div className={"analytics-inline-stats"}>
          <InlineStat
            label={i18n.t("analytics___Nuevos")}
            value={formatNumber(pickup.buyers - pickup.returningBuyers)}
          />
          <InlineStat label={i18n.t("analytics___Ya habían pedido")} value={formatNumber(pickup.returningBuyers)} />
          <InlineStat
            label={i18n.t("analytics___Pedidos por visita")}
            value={formatNullablePercent(pickup.ordersPerLoad)}
          />
        </div>
      </div>
    </section>
  );
}
