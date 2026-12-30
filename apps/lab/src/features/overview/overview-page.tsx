import { InlineMessage, OverviewPanel } from "@jmurga97/components";
import { useQuery } from "@tanstack/react-query";

import { errorMessage } from "~/lib/query-client";
import { trpc } from "~/lib/trpc";
import { count, usd } from "~/shared/format";
import { PageHeader } from "~/shared/page";

export function OverviewPage() {
  const overview = useQuery(trpc.lab.overview.queryOptions());
  const data = overview.data;
  const loading = overview.isPending;

  return (
    <>
      <PageHeader title="Resumen" />
      {overview.error ? <InlineMessage message={errorMessage(overview.error)} tone="error" /> : null}
      <div className="ming-grid">
        <OverviewPanel
          title="Embudo"
          loading={loading}
          stats={[
            { id: "participants", label: "Verificados", value: count(data?.participants ?? 0) },
            { id: "referrals", label: "Referidos", value: count(data?.referrals ?? 0) },
            { id: "purchases", label: "Compras", value: count(data?.purchases ?? 0) },
          ]}
        />
        <OverviewPanel
          title="Recompensas"
          loading={loading}
          stats={[
            { id: "owed", label: "Por pagar", value: usd(data?.owedCents ?? 0) },
            { id: "paid", label: "Pagado", value: usd(data?.paidCents ?? 0) },
            { id: "revenue", label: "Ingresos", value: usd(data?.revenueCents ?? 0) },
          ]}
        />
      </div>
    </>
  );
}
