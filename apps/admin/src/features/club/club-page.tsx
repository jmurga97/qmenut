import { Badge, Button, ConfirmAction, Field, Input, Select } from "@jmurga97/components";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { i18n } from "~/lib/i18n";
import { trpc } from "~/lib/trpc";
import { EntityListCard } from "~/shared/components/entity-list-card";
import { useCan } from "~/shared/hooks/use-can";
import { useSelectedBranch } from "~/shared/hooks/use-selected-branch";

import type { FormEvent } from "react";
import type { RouterOutputs } from "~/lib/trpc";

type Overview = RouterOutputs["admin"]["club"]["overview"];
type Plan = Overview["plans"][number];

const WINDOWS = [
  { id: "day", label: i18n.t("club___Al día") },
  { id: "month", label: i18n.t("club___Al mes") },
];
const STATUS: Record<string, { label: string; tone: "success" | "warning" | "neutral" }> = {
  active: { label: i18n.t("club___Activa"), tone: "success" },
  past_due: { label: i18n.t("club___Pago pendiente"), tone: "warning" },
  unpaid: { label: i18n.t("club___Impagada"), tone: "warning" },
  canceled: { label: i18n.t("club___Terminada"), tone: "neutral" },
};

function money(cents: number, currency: string) {
  return new Intl.NumberFormat(i18n.language, { style: "currency", currency }).format(cents / 100);
}
function date(ms: number) {
  return new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" }).format(ms);
}
function text(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export function ClubPage() {
  const manage = useCan("loyalty.manage");
  const branch = useSelectedBranch();
  return (
    <div className="ming-stack">
      {branch ? <Today branchId={branch.id} key={branch.id} /> : null}
      {manage ? <Manage /> : null}
    </div>
  );
}

function Manage() {
  const { data } = useSuspenseQuery(trpc.admin.club.overview.queryOptions());
  const [editing, setEditing] = useState<Plan | "new" | null>(null);
  const active = data.plans.filter((plan) => !plan.archivedAt).length;
  return (
    <>
      {!data.enabled && (
        <div className="admin-card">
          <p>{i18n.t("club___Vende a tus clientes una cuota mensual con su café o desayuno incluido.")}</p>
          <a
            href="https://wa.me/34600000000?text=Hola%2C%20quiero%20activar%20el%20club%20en%20QMenut"
            rel="noreferrer"
            target="_blank"
          >
            {i18n.t("club___Habla con nosotros")}
          </a>
        </div>
      )}
      {data.enabled && !data.connected && (
        <div className="admin-card">
          <p>{i18n.t("club___Conecta Stripe para cobrar las cuotas en tu cuenta.")}</p>
          <Link to="/billing">{i18n.t("club___Ir a facturación")}</Link>
        </div>
      )}
      {data.enabled && (
        <EntityListCard
          action={
            <Button disabled={!data.connected || editing !== null} onClick={() => setEditing("new")} variant="primary">
              {i18n.t("club___Nuevo plan")}
            </Button>
          }
          count={data.plans.length}
          emptyText={i18n.t("club___Crea el primer plan: qué incluye, cuántos y cada cuánto.")}
          title={i18n.t("club___Planes")}
        >
          {editing === "new" && <PlanForm currency={data.currency} onDone={() => setEditing(null)} />}
          {data.plans.map((plan) =>
            editing !== "new" && editing?.id === plan.id ? (
              <PlanForm currency={data.currency} key={plan.id} plan={plan} onDone={() => setEditing(null)} />
            ) : (
              <PlanRow
                key={plan.id}
                last={active === 1}
                plan={plan}
                onEdit={editing === null ? () => setEditing(plan) : undefined}
              />
            ),
          )}
        </EntityListCard>
      )}
      {data.plans.length > 0 && <Members />}
    </>
  );
}

function PlanRow({ plan, last, onEdit }: { plan: Plan; last: boolean; onEdit?: () => void }) {
  const queryClient = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const archive = useMutation(
    trpc.admin.club.archivePlan.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: trpc.admin.club.pathKey() });
        setConfirm(false);
      },
      onError: (error) => toast.error(error.message),
    }),
  );
  const allowance = `${plan.quantity} × ${plan.itemLabel} ${plan.window === "day" ? i18n.t("club___al día") : i18n.t("club___al mes")}`;
  return (
    <li className="loyalty-reward-admin-row">
      <div>
        <strong>{plan.name}</strong>
        <p>
          {allowance} · {money(plan.priceAmount, plan.currency)}
          {i18n.t("club___/mes")} · {i18n.t("club___{{count}} socios", { count: plan.members })}
        </p>
      </div>
      {plan.archivedAt ? (
        <Badge tone="neutral">{i18n.t("club___Archivado")}</Badge>
      ) : (
        <div className="ming-cluster">
          <Button disabled={!onEdit} onClick={onEdit} size="sm" variant="secondary">
            {i18n.t("club___Editar")}
          </Button>
          <Button disabled={archive.isPending} onClick={() => setConfirm(true)} size="sm" variant="ghost">
            {i18n.t("club___Archivar")}
          </Button>
          <ConfirmAction
            cancelLabel={i18n.t("shared___Volver")}
            confirmLabel={i18n.t("club___Archivar")}
            message={
              last
                ? i18n.t("club___El Club dejará de aparecer en tu carta; los socios actuales siguen.")
                : i18n.t("club___Los socios actuales lo conservan hasta que cancelen.")
            }
            onConfirm={() => archive.mutate({ id: plan.id })}
            onOpenChange={(open) => {
              if (!archive.isPending) setConfirm(open);
            }}
            open={confirm}
            pending={archive.isPending}
            pendingLabel={i18n.t("shared___Procesando…")}
            title={i18n.t("club___¿Archivar «{{name}}»?", { name: plan.name })}
          />
        </div>
      )}
    </li>
  );
}

function PlanForm({ plan, currency, onDone }: { plan?: Plan; currency: string; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [period, setPeriod] = useState(plan?.window ?? "day");
  const save = useMutation(
    trpc.admin.club.savePlan.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: trpc.admin.club.pathKey() });
        onDone();
      },
      onError: (error) => toast.error(error.message),
    }),
  );
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const price = Number(text(form, "price").replace(",", "."));
    const quantity = Math.trunc(Number(text(form, "quantity")));
    save.mutate({
      id: plan?.id,
      name: text(form, "name"),
      description: text(form, "description") || null,
      itemLabel: text(form, "itemLabel"),
      dishId: plan?.dishId ?? null,
      quantity,
      window: period === "month" ? "month" : "day",
      priceAmount: Math.round(price * 100),
    });
  };
  return (
    <li className="admin-card loyalty-reward-editor">
      <form className="ming-stack" onSubmit={submit}>
        <div className="admin-kicker">{plan ? i18n.t("club___Editar plan") : i18n.t("club___Nuevo plan")}</div>
        <div className="admin-form-grid--two">
          <Field label={i18n.t("club___Nombre")}>
            <Input
              defaultValue={plan?.name}
              maxLength={80}
              name="name"
              placeholder={i18n.t("club___Café diario")}
              required
            />
          </Field>
          <Field label={i18n.t("club___Producto incluido")}>
            <Input
              defaultValue={plan?.itemLabel}
              maxLength={80}
              name="itemLabel"
              placeholder={i18n.t("club___Café")}
              required
            />
          </Field>
          <Field label={i18n.t("club___Cantidad")}>
            <Input defaultValue={plan?.quantity ?? 1} max={10} min={1} name="quantity" required type="number" />
          </Field>
          <Field label={i18n.t("club___Cada")}>
            <Select
              ariaLabel={i18n.t("club___Cada")}
              onValueChange={(value) => setPeriod(value === "month" ? "month" : "day")}
              options={WINDOWS}
              value={period}
            />
          </Field>
          <Field label={i18n.t("club___Precio al mes ({{currency}})", { currency })}>
            <Input
              defaultValue={plan ? (plan.priceAmount / 100).toFixed(2) : undefined}
              inputMode="decimal"
              name="price"
              pattern="\d+([.,]\d{1,2})?"
              required
            />
          </Field>
          <Field label={i18n.t("club___Descripción")} optionalLabel={i18n.t("shared___Optional")}>
            <Input defaultValue={plan?.description ?? undefined} maxLength={300} name="description" />
          </Field>
        </div>
        {plan ? (
          <p className="admin-copy">{i18n.t("club___Un cambio de precio solo afecta a los nuevos socios.")}</p>
        ) : null}
        <div className="ming-cluster">
          <Button disabled={save.isPending} type="submit" variant="primary">
            {i18n.t("club___Guardar plan")}
          </Button>
          <Button onClick={onDone} variant="ghost">
            {i18n.t("club___Cancelar")}
          </Button>
        </div>
      </form>
    </li>
  );
}

function Members() {
  const members = useQuery(trpc.admin.club.members.queryOptions());
  const rows = members.data ?? [];
  return (
    <EntityListCard
      action={null}
      count={rows.length}
      emptyText={i18n.t("club___Aún no hay socios.")}
      title={i18n.t("club___Socios")}
    >
      {rows.map((member) => {
        const status = STATUS[member.status] ?? { label: member.status, tone: "neutral" as const };
        const until = member.cancelAtPeriodEnd ? i18n.t("club___Termina el") : i18n.t("club___Renueva el");
        return (
          <li className="loyalty-reward-admin-row" key={member.id}>
            <div>
              <strong>{member.email}</strong>
              <p>
                {member.planName} · {until} {date(member.currentPeriodEnd)}
              </p>
            </div>
            <Badge tone={status.tone}>{status.label}</Badge>
          </li>
        );
      })}
    </EntityListCard>
  );
}

/** Counter view: today's redemptions at this branch, with undo for a mistaken tap. */
function Today({ branchId }: { branchId: string }) {
  const today = useQuery(trpc.admin.club.today.queryOptions({ branchId }, { refetchInterval: 15_000 }));
  const undo = useMutation(
    trpc.admin.club.undo.mutationOptions({
      onSuccess: () => void today.refetch(),
      onError: (error) => toast.error(error.message),
    }),
  );
  const rows = today.data ?? [];
  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: "short" });
  return (
    <EntityListCard
      action={null}
      count={rows.length}
      emptyText={i18n.t("club___Hoy no se ha canjeado nada del club en este local.")}
      title={i18n.t("club___Canjes de hoy")}
    >
      {rows.map((row) => (
        <li className="loyalty-reward-admin-row" key={row.id}>
          <div>
            <strong>
              {time.format(row.createdAt)} · {row.itemLabel}
            </strong>
            <p>{row.email}</p>
          </div>
          {row.undoneAt ? (
            <Badge tone="neutral">{i18n.t("club___Deshecho")}</Badge>
          ) : (
            <Button disabled={undo.isPending} onClick={() => undo.mutate({ id: row.id })} size="sm" variant="secondary">
              {i18n.t("club___Deshacer")}
            </Button>
          )}
        </li>
      ))}
    </EntityListCard>
  );
}
