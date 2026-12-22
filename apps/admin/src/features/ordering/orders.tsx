import { Badge, Button, ConfirmAction, Field, Select, Switch } from "@jmurga97/components";
import { reportedAmount, reportedMethodNames } from "@qmenut/db/domain/ordering";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { errorCode } from "~/lib/errors";
import { i18n } from "~/lib/i18n";
import { trpc, trpcClient } from "~/lib/trpc";
import { PageHeader } from "~/shared/components/page-header";
import { useCan } from "~/shared/hooks/use-can";
import { useSelectedBranch } from "~/shared/hooks/use-selected-branch";
import { formatMoney } from "~/shared/services/money";
import { useShellMobile } from "~/shared/stores/shell-store";

import { Locked } from "./settings";

import type en from "~/lib/locales/en/translation.json";
import type { RouterOutputs } from "~/lib/trpc";

type Row = RouterOutputs["admin"]["ordering"]["list"]["rows"][number];
const stages = ["received", "accepted", "ready"] as const;
const labels = {
  received: "Nuevos",
  accepted: "En preparación",
  ready: "Listos",
  collected: "Entregado",
  not_collected: "No recogido",
  cancelled: "Cancelado",
  expired: "Caducado",
  rejected: "Rechazado",
  awaiting_payment: "Pago pendiente",
} as const;
const actions = {
  accept: "Aceptar",
  reject: "Rechazar",
  markReady: "Listo",
  markCollected: "Entregado",
  markNotCollected: "No recogido",
  cancel: "Cancelar",
} as const;
type Action = keyof typeof actions;
const done = {
  accept: "Pedido #{{number}} aceptado",
  reject: "Pedido #{{number}} rechazado",
  markReady: "Pedido #{{number}} listo",
  markCollected: "Pedido #{{number}} entregado",
  markNotCollected: "Pedido #{{number}} no recogido",
  cancel: "Pedido #{{number}} cancelado",
} as const;
const t = (text: keyof (typeof en)["ordering"], values?: Record<string, unknown>) =>
  i18n.t(`ordering___${text}`, values);
export function OrdersPage() {
  const branch = useSelectedBranch();
  return branch ? <Inbox key={branch.id} branchId={branch.id} name={branch.name} /> : null;
}
function useSignal(rows: Row[]) {
  const previous = useRef<Set<string> | null>(null);
  const audio = useRef<AudioContext | null>(null);
  useEffect(() => {
    function unlock() {
      audio.current ??= new AudioContext();
      void audio.current.resume();
    }
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      void audio.current?.close();
      audio.current = null;
    };
  }, []);
  useEffect(() => {
    const ids = rows.filter((r) => r.status === "received").map((r) => r.id);
    const context = audio.current;
    if (context && previous.current && ids.some((id) => !previous.current?.has(id))) {
      const tone = context.createOscillator();
      const volume = context.createGain();
      volume.gain.setValueAtTime(0.12, context.currentTime);
      volume.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.45);
      tone.connect(volume).connect(context.destination);
      tone.start();
      tone.stop(context.currentTime + 0.5);
    }
    previous.current = new Set(ids);
  }, [rows]);
}
function Inbox({ branchId, name }: { branchId: string; name: string }) {
  const mobile = useShellMobile();
  const manage = useCan("ordering.manage");
  const [tab, setTab] = useState<(typeof stages)[number]>("received");
  const list = useSuspenseQuery(
    trpc.admin.ordering.list.queryOptions({ branchId }, { refetchInterval: 10_000, refetchOnWindowFocus: true }),
  );
  const { rows, timeZone, pausedBy, access, isEnabled } = list.data;
  useSignal(rows);
  const pause = useMutation(
    trpc.admin.ordering.setPaused.mutationOptions({
      onSuccess: async () => {
        await list.refetch();
      },
    }),
  );
  const history = rows.filter((r) => !stages.some((stage) => r.status === stage));
  const tickets = (items: Row[]) => items.map((row) => <Ticket key={row.id} row={row} timeZone={timeZone} />);
  return (
    <div className="ming-page">
      <PageHeader
        kicker={name}
        title={t("Pedidos")}
        actions={manage && access ? <Link to="/pedidos/ajustes">{t("Ajustes")}</Link> : null}
      />
      {!access && <Locked />}
      {access && (
        <div className="ming-cluster">
          <Switch
            label={t("Pausar pedidos")}
            checked={Boolean(pausedBy)}
            disabled={pause.isPending}
            onCheckedChange={(paused) => pause.mutate({ branchId, paused })}
          />
          {!isEnabled && <Badge tone="neutral">{t("Desactivados")}</Badge>}
          {pausedBy === "auto" && <Badge tone="warning">{t("Pausado tras dos pedidos sin responder")}</Badge>}
        </div>
      )}
      {list.isError && <Button onClick={() => void list.refetch()}>{t("Reintentar")}</Button>}
      {(access || rows.length > 0) && (
        <>
          {mobile && (
            <div className="ming-cluster">
              {stages.map((stage) => (
                <Button
                  key={stage}
                  size="sm"
                  aria-pressed={tab === stage}
                  variant={tab === stage ? "secondary" : "ghost"}
                  onClick={() => setTab(stage)}
                >
                  {t(labels[stage])} · {rows.filter((r) => r.status === stage).length}
                </Button>
              ))}
            </div>
          )}
          <div className="order-board">
            {stages
              .filter((s) => !mobile || s === tab)
              .map((stage) => {
                const items = rows.filter((r) => r.status === stage).toReversed();
                return (
                  <section key={stage}>
                    <h2>
                      {t(labels[stage])} · {items.length}
                    </h2>
                    {items.length > 0 ? tickets(items) : <p className="admin-copy">{t("Sin pedidos")}</p>}
                  </section>
                );
              })}
          </div>
          <details>
            <summary>
              {t("Hoy")} · {history.length}
            </summary>
            <div className="order-board">{tickets(history)}</div>
          </details>
        </>
      )}
    </div>
  );
}
function Countdown({ end }: { end: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const left = Math.max(0, Math.ceil((end - now) / 1000));
  return (
    <time>
      {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
    </time>
  );
}
function Ticket({ row, timeZone }: { row: Row; timeZone: string }) {
  const time = new Intl.DateTimeFormat(i18n.language, { hour: "2-digit", minute: "2-digit", timeZone }).format(
    row.pickupAt,
  );
  const unpaid = ({ online: "Pago online", in_person: "Paga al recoger", reported: "Comprobar pago" } as const)[
    row.paymentOption
  ];
  const payment = t(row.paidAt ? "Pagado" : unpaid);
  const method = row.paymentMethod;
  const due = method && reportedAmount({ kind: method, total: row.total, currency: row.currency, rate: row.vesRate });
  return (
    <article className="admin-card order-ticket">
      <header>
        <strong>#{row.number}</strong>
        {row.status === "received" && row.expiresAt ? <Countdown end={row.expiresAt} /> : t(labels[row.status])}
      </header>
      <div>
        {row.isAsap ? t("Lo antes posible") + " · " : ""}
        {time}
      </div>
      {row.lines.map((line) => (
        <div key={line.position}>
          <b>
            {line.quantity} × {line.name}
          </b>
          <div>{line.choices.map((c) => c.option).join(" · ")}</div>
        </div>
      ))}
      {row.note && <blockquote>{row.note}</blockquote>}
      <div>
        {row.contactName} · <a href={`tel:${row.contactPhone}`}>{row.contactPhone}</a>
      </div>
      <div>
        {row.pendingAction && <Badge tone="neutral">{t("Procesando…")}</Badge>}{" "}
        <Badge tone={row.paidAt ? "success" : "neutral"}>{row.refundedAt ? t("Reembolsado") : payment}</Badge>{" "}
        {formatMoney(row.total, row.currency)}
      </div>
      {method && (
        <div>
          <b>{reportedMethodNames[method]}</b>
          {due && ` · ${formatMoney(due.amount, due.currency)}`} ·{" "}
          {{ pago_movil: t("Ref."), zelle: t("Titular"), binance: t("ID de orden") }[method]}{" "}
          <b>{row.paymentReference}</b>
        </div>
      )}
      {stages.some((s) => s === row.status) && <TicketActions row={row} />}
    </article>
  );
}
function failure(err: Error) {
  if (err.message === "PAYMENT_EXPIRED") return t("El pago ya no es válido");
  if (errorCode(err) === "CONFLICT") return t("Otro dispositivo ya respondió");
  // A Stripe failure keeps the action claimed and the minute job finishes it.
  return t("No se pudo completar. Lo reintentamos en un minuto.");
}
/** What the guest paid, in the currency they paid in, as the ticket shows it. */
function paidAmount(row: Row) {
  const method = row.paymentMethod;
  const due = method && reportedAmount({ kind: method, total: row.total, currency: row.currency, rate: row.vesRate });
  return due ? formatMoney(due.amount, due.currency) : formatMoney(row.total, row.currency);
}
function cancelMessage(row: Row) {
  if (!row.paidAt) return t("Se avisará al cliente.");
  if (row.paymentOption === "reported") return t("Devuelve el pago al cliente.");
  return t("Se devolverán {{amount}} al cliente.", { amount: paidAmount(row) });
}
/** Accept captures and reject releases the card hold; cancel after acceptance refunds online and asks staff to return reported money. */
function outcome(action: Action, row: Row) {
  const values = { number: row.number, amount: paidAmount(row) };
  if (action === "reject" && row.paymentOption === "online")
    return t("Pedido #{{number}} rechazado · sin cargo", values);
  if (action === "cancel" && row.paidAt)
    return t(
      row.paymentOption === "reported"
        ? "Pedido #{{number}} cancelado · devuelve {{amount}}"
        : "Pedido #{{number}} cancelado · reembolso de {{amount}}",
      values,
    );
  return t(done[action], values);
}
function TicketActions({ row }: { row: Row }) {
  const [delay, setDelay] = useState("0");
  const [confirm, setConfirm] = useState(false);
  const cache = useQueryClient();
  const mutation = useMutation({
    mutationFn: (action: Action) =>
      trpcClient.admin.ordering[action].mutate({
        id: row.id,
        branchId: row.branchId,
        pickupAt: action === "accept" && delay !== "0" ? row.pickupAt + Number(delay) * 60_000 : undefined,
      }),
    onSuccess: (_data, action) => toast.success(outcome(action, row)),
    onError: (err) => toast.error(failure(err)),
    onSettled: () => cache.invalidateQueries({ queryKey: trpc.admin.ordering.list.pathKey() }),
  });
  const button = (action: Action, primary = false) => (
    <Button
      variant={primary ? "primary" : "secondary"}
      disabled={mutation.isPending || Boolean(row.pendingAction)}
      onClick={() => mutation.mutate(action)}
    >
      {t(action === "markCollected" && !row.paidAt ? "Cobrado y entregado" : actions[action])}
    </Button>
  );
  if (row.status === "received")
    return (
      <>
        <Field label={t("Retrasar")}>
          <Select
            ariaLabel={t("Retrasar")}
            value={delay}
            onValueChange={(v) => setDelay(v ?? "0")}
            options={[0, 10, 20, 30].map((n) => ({ id: String(n), label: n ? `+${n} min` : t("Sin retraso") }))}
          />
        </Field>
        <div className="ming-cluster">
          {button("accept", true)}
          {button("reject")}
        </div>
      </>
    );
  return (
    <div className="ming-cluster">
      {row.status === "accepted" ? (
        button("markReady", true)
      ) : (
        <>
          {button("markCollected", true)}
          {button("markNotCollected")}
        </>
      )}
      <Button
        variant="ghost"
        disabled={mutation.isPending || Boolean(row.pendingAction)}
        onClick={() => setConfirm(true)}
      >
        {t("Cancelar")}
      </Button>
      <ConfirmAction
        title={t("¿Cancelar pedido?")}
        message={cancelMessage(row)}
        open={confirm}
        onOpenChange={setConfirm}
        onConfirm={() => mutation.mutate("cancel")}
        cancelLabel={t("Volver")}
        confirmLabel={t("Cancelar pedido")}
        pending={mutation.isPending}
        pendingLabel={t("Procesando…")}
      />
    </div>
  );
}
