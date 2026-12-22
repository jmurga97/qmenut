import { Button, Checkbox, Field, Input } from "@jmurga97/components";
import { reportedMethodNames } from "@qmenut/db/domain/ordering";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { i18n } from "~/lib/i18n";
import { trpc } from "~/lib/trpc";
import { CategoryOrdering } from "~/shared/components/category-ordering";
import { PageHeader } from "~/shared/components/page-header";
import { useCan } from "~/shared/hooks/use-can";
import { useSelectedBranch } from "~/shared/hooks/use-selected-branch";

import "./styles.css";
import type { ReportedMethods } from "@qmenut/db/domain/ordering";
import type { RouterOutputs } from "~/lib/trpc";

export function Locked() {
  return (
    <div className="admin-card">
      <p>{i18n.t("ordering___Activa los pedidos para recoger en tu local.")}</p>
      <a
        href="https://wa.me/34600000000?text=Hola%2C%20quiero%20activar%20los%20pedidos%20en%20QMenut"
        rel="noreferrer"
        target="_blank"
      >
        {i18n.t("ordering___Habla con nosotros")}
      </a>
    </div>
  );
}
export function SettingsPage() {
  const branch = useSelectedBranch();
  const manage = useCan("ordering.manage");
  if (!branch || !manage) return <Link to="/pedidos">{i18n.t("ordering___Pedidos")}</Link>;
  return <Settings key={branch.id} branchId={branch.id} />;
}
function Settings({ branchId }: { branchId: string }) {
  const { data } = useSuspenseQuery(trpc.admin.ordering.settings.queryOptions({ branchId }));
  return (
    <div className="ming-page">
      <PageHeader
        title={i18n.t("ordering___Ajustes")}
        kicker={<Link to="/pedidos">{i18n.t("ordering___Pedidos")}</Link>}
      />
      {data ? <SettingsForm row={data} /> : <Locked />}
    </div>
  );
}
const blank = { pago_movil: { bank: "", phone: "", document: "" }, zelle: { email: "" }, binance: { account: "" } };
const fields = {
  pago_movil: { bank: "Banco", phone: "Teléfono", document: "Cédula o RIF" },
  zelle: { email: "Correo de Zelle" },
  binance: { account: "Binance Pay ID o correo" },
} as const;
/** The ways guests pay before staff accept (ADR 0014): ticking a method asks for the details guests pay to. */
function ReportedMethodsFields({
  value,
  onChange,
}: {
  value: ReportedMethods;
  onChange: (v: ReportedMethods) => void;
}) {
  return (
    <fieldset className="ming-stack">
      <legend>{i18n.t("ordering___Pago reportado")}</legend>
      <p>
        {i18n.t(
          "ordering___El cliente paga a estos datos y envía la referencia. Acepta el pedido solo cuando encuentres el pago.",
        )}
      </p>
      {(Object.keys(fields) as (keyof typeof fields)[]).map((kind) => {
        const details: Record<string, string> | undefined = value[kind];
        return (
          <div key={kind} className="ming-stack">
            <Checkbox
              label={reportedMethodNames[kind]}
              checked={Boolean(details)}
              onCheckedChange={(on) => onChange({ ...value, [kind]: on ? blank[kind] : undefined })}
            />
            {details &&
              Object.entries(fields[kind]).map(([field, label]) => (
                <Field key={field} label={i18n.t(`ordering___${label}`)}>
                  <Input
                    required
                    type={field === "email" ? "email" : "text"}
                    value={details[field] ?? ""}
                    onValueChange={(text) => onChange({ ...value, [kind]: { ...details, [field]: text } })}
                  />
                </Field>
              ))}
          </div>
        );
      })}
    </fieldset>
  );
}
function SettingsForm({ row }: { row: NonNullable<RouterOutputs["admin"]["ordering"]["settings"]> }) {
  const cache = useQueryClient();
  const [online, setOnline] = useState(row.connected && row.payOnline);
  const [counter, setCounter] = useState(row.payInPerson);
  const [enabled, setEnabled] = useState(row.isEnabled);
  const [minutes, setMinutes] = useState(String(row.prepMinutes));
  const [methods, setMethods] = useState<ReportedMethods>(row.reportedMethods ?? {});
  const reported = row.canReport && Object.values(methods).some(Boolean);
  const none = !online && !counter && !reported;
  const billing = useCan("billing.manage");
  const save = useMutation(
    trpc.admin.ordering.saveSettings.mutationOptions({
      onSuccess: async () => {
        await cache.invalidateQueries({ queryKey: trpc.admin.ordering.pathKey() });
        toast.success(i18n.t("ordering___Ajustes guardados"));
      },
    }),
  );
  return (
    <div className="order-settings">
      <form
        className="admin-card"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate({
            branchId: row.branchId,
            isEnabled: enabled,
            payInPerson: counter,
            payOnline: online,
            reportedMethods: reported ? methods : null,
            prepMinutes: Number(minutes),
          });
        }}
      >
        <Checkbox
          label={i18n.t("ordering___Aceptar pedidos para recoger")}
          checked={enabled}
          onCheckedChange={setEnabled}
        />
        <Field label={i18n.t("ordering___Preparación en minutos")}>
          <Input required type="number" min={5} max={120} value={minutes} onValueChange={setMinutes} />
        </Field>
        <Checkbox label={i18n.t("ordering___Paga al recoger")} checked={counter} onCheckedChange={setCounter} />
        {row.canReport ? (
          <ReportedMethodsFields value={methods} onChange={setMethods} />
        ) : (
          <>
            <Checkbox
              label={i18n.t("ordering___Pago online")}
              disabled={!row.connected}
              checked={online}
              onCheckedChange={setOnline}
            />
            {!row.connected && billing && <Link to="/billing">{i18n.t("billing___Conectar Stripe")}</Link>}
          </>
        )}
        {none && <p role="alert">{i18n.t("ordering___Elige una forma de pago.")}</p>}
        <Button type="submit" variant="primary" disabled={save.isPending || none}>
          {i18n.t("ordering___Guardar")}
        </Button>
      </form>
      <section className="admin-card">
        <h2>{i18n.t("ordering___Categorías disponibles")}</h2>
        {row.categories.map((c) => (
          <CategoryOrdering key={c.id} branchId={row.branchId} categoryId={c.id} label={c.name} />
        ))}
      </section>
    </div>
  );
}
