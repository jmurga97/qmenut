import { QmCodeInput } from "@qmenut/ui/components/qm-code-input/react";
import { ArrowRight, Sparkles, X } from "@qmenut/ui/icons";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import { getTrpcErrorCode } from "~/lib/trpc-client";
import { useAppTrpc } from "~/shared/hooks/use-app-trpc";
import { useCart } from "~/shared/ordering/cart-state";

import "~/shared/ordering/ordering.css";
import "./club.css";
import type { SubmitEvent } from "react";
import type { RouterOutputs } from "~/lib/trpc-client";

const storageKey = (host: string) => `qm-club-pass:${host}`;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
/** The emailed link's token (`#t=`) wins until it is stored; then the one this device keeps. */
function readPass(host: string) {
  const fromLink = new URLSearchParams(window.location.hash.slice(1)).get("t");
  try {
    return fromLink ?? localStorage.getItem(storageKey(host));
  } catch {
    return fromLink;
  }
}
function savePass(host: string, token: string | null) {
  try {
    if (token) localStorage.setItem(storageKey(host), token);
    else localStorage.removeItem(storageKey(host));
  } catch {
    /* Private mode: the pass still works until the tab closes. */
  }
  for (const listener of listeners) listener();
}
/** Undefined while server-rendering: storage only exists in the browser. */
const onServer = (): undefined => {};
function useStoredPass(host: string) {
  return useSyncExternalStore(subscribe, () => readPass(host), onServer);
}
function field(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}
function errorCode(error: unknown) {
  if (!(error instanceof Error)) return "";
  const code = getTrpcErrorCode(error);
  return code === "UNAUTHORIZED" || code === "TOO_MANY_REQUESTS" ? code : error.message;
}

function usePrice() {
  const { effectiveLocale } = useCart();
  return (amount: number, currency: string) =>
    new Intl.NumberFormat(effectiveLocale, { style: "currency", currency }).format(amount / 100);
}

export function ClubJoin() {
  const { host, locale, effectiveLocale } = useCart();
  const { t } = useTranslation();
  const trpc = useAppTrpc();
  const price = usePrice();
  const plans = useQuery(trpc.club.plans.queryOptions({ host }));
  const hasPass = Boolean(useStoredPass(host));
  const checkout = useMutation(
    trpc.club.checkout.mutationOptions({ onSuccess: ({ url }) => window.location.assign(url) }),
  );
  const resend = useMutation(trpc.club.resendPass.mutationOptions());
  const join = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    checkout.mutate({
      host,
      planId: field(form, "plan"),
      email: field(form, "email"),
      locale: effectiveLocale,
      termsAccepted: true,
    });
  };
  const sendLink = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    resend.mutate({ host, email: field(new FormData(event.currentTarget), "email"), locale: effectiveLocale });
  };
  const data = plans.data;
  const signup = data?.open && (
    <form className="pickup-stack" onSubmit={join}>
      <p className="pickup-muted">{t("club.intro")}</p>
      <fieldset>
        <legend>{t("club.choose")}</legend>
        {data.plans.map((plan, index) => (
          <label key={plan.id}>
            <input type="radio" name="plan" value={plan.id} required defaultChecked={index === 0} />
            <span className="club-plan">
              <strong>{plan.name}</strong>
              <span className="pickup-muted">
                {t(`club.allowance.${plan.window}`, { count: plan.quantity, item: plan.itemLabel })}
              </span>
              {plan.description && <span className="pickup-muted">{plan.description}</span>}
            </span>
            <strong>{t("club.perMonth", { price: price(plan.priceAmount, plan.currency) })}</strong>
          </label>
        ))}
      </fieldset>
      <label>
        {t("club.email")}
        <input required type="email" name="email" autoComplete="email" maxLength={254} />
      </label>
      <label>
        <input required type="checkbox" name="terms" />
        <span>
          {t("club.accept")}{" "}
          <Link to="/{-$locale}/club/condiciones" params={{ locale }}>
            {t("club.terms")}
          </Link>
        </span>
      </label>
      {checkout.isError && (
        <p role="alert">{t(errorCode(checkout.error) === "ALREADY_MEMBER" ? "club.alreadyMember" : "club.error")}</p>
      )}
      <button type="submit" className="pickup-submit" disabled={checkout.isPending || checkout.isSuccess}>
        {t("club.join")}
        <ArrowRight className="order-icon" size={18} />
      </button>
    </form>
  );
  return (
    <div className="pickup-stack club">
      {hasPass && (
        <Link className="pickup-submit club-cta" to="/{-$locale}/club/pase" params={{ locale }}>
          {t("club.myPass")}
          <ArrowRight className="order-icon" size={18} />
        </Link>
      )}
      {!data && <p role="status">{plans.isPending ? "…" : t("club.error")}</p>}
      {data && !data.open && <p>{t("club.closed")}</p>}
      {hasPass && signup ? (
        <details>
          <summary>{t("club.joinAnother")}</summary>
          {signup}
        </details>
      ) : (
        signup
      )}
      <details>
        <summary>{t("club.member")}</summary>
        <form className="pickup-stack" onSubmit={sendLink}>
          <p className="pickup-muted">{t("club.resendHint")}</p>
          <label>
            {t("club.email")}
            <input required type="email" name="email" autoComplete="email" maxLength={254} />
          </label>
          {resend.isSuccess && <p role="status">{t("club.resendSent")}</p>}
          {resend.isError && <p role="alert">{t("club.error")}</p>}
          <button type="submit" className="pickup-submit" disabled={resend.isPending}>
            {t("club.resend")}
          </button>
        </form>
      </details>
    </div>
  );
}

/** Reads the pass from the emailed link (`#t=`) or from Checkout's return (`session_id`), then keeps it on this device. */
function usePassToken() {
  const { host, locale } = useCart();
  const { session_id: sessionId } = useSearch({ from: "/{-$locale}/club/pase" });
  const navigate = useNavigate();
  const trpc = useAppTrpc();
  const token = useStoredPass(host);
  const claim = useMutation(
    trpc.club.claim.mutationOptions({
      onSuccess: (result) => savePass(host, result.token),
      onSettled: () => void navigate({ to: "/{-$locale}/club/pase", params: { locale }, replace: true }),
    }),
  );
  const { mutate } = claim;
  useEffect(() => {
    const fromLink = new URLSearchParams(window.location.hash.slice(1)).get("t");
    if (fromLink) {
      // The token is a bearer credential: keep it on the device, out of history and the address bar.
      savePass(host, fromLink);
      history.replaceState(null, "", window.location.pathname);
    } else if (sessionId) mutate({ host, sessionId });
  }, [host, sessionId, mutate]);
  return { token, loading: token === undefined || claim.isPending || (Boolean(sessionId) && claim.isIdle) };
}

function codeStatus(redeem: { isPending: boolean; isError: boolean }, error: string) {
  if (redeem.isPending) return "submitting";
  if (error === "TOO_MANY_REQUESTS") return "throttled";
  return redeem.isError ? "error" : "idle";
}

function BackToClub() {
  const { locale } = useCart();
  const { t } = useTranslation();
  return (
    <Link className="order-action order-action--boxed" to="/{-$locale}/club" params={{ locale }}>
      <span className="order-label">{t("club.backToClub")}</span>
      <ArrowRight className="order-icon" size={18} />
    </Link>
  );
}

export function ClubPass() {
  const { host } = useCart();
  const { t } = useTranslation();
  const trpc = useAppTrpc();
  const { token, loading } = usePassToken();
  const pass = useQuery(
    trpc.club.pass.queryOptions({ host, token: token ?? "" }, { enabled: Boolean(token), retry: false }),
  );
  const unauthorized = errorCode(pass.error) === "UNAUTHORIZED";
  if (loading || (token && pass.isPending)) return <p role="status">…</p>;
  if (!token || unauthorized)
    return (
      <div className="pickup-stack club">
        <p>{t(unauthorized ? "club.pass.signedOut" : "club.pass.none")}</p>
        <BackToClub />
      </div>
    );
  if (!pass.data) return <p role="alert">{t("club.error")}</p>;
  return <PassCard token={token} pass={pass.data} onChange={() => void pass.refetch()} />;
}

type PassData = RouterOutputs["club"]["pass"];

function PassCard({ token, pass, onChange }: { token: string; pass: PassData; onChange: () => void }) {
  const { t } = useTranslation();
  const [confirmedAt, setConfirmedAt] = useState<number | null>(null);
  if (confirmedAt) return <Confirmation at={confirmedAt} item={pass.itemLabel} onClose={() => setConfirmedAt(null)} />;
  return (
    <div className="pickup-stack club">
      <section className="club-pass" aria-labelledby="club-pass-title">
        <span className="pickup-muted">{pass.restaurantName}</span>
        <h1 id="club-pass-title">{pass.planName}</h1>
        <span className="pickup-muted">{pass.email}</span>
        {pass.active ? (
          <p className="club-left">
            <strong>{pass.left}</strong>
            {t(`club.pass.left.${pass.window}`, { count: pass.left, item: pass.itemLabel })}
          </p>
        ) : (
          <p role="alert">{t(pass.status === "canceled" ? "club.pass.ended" : "club.pass.unpaid")}</p>
        )}
      </section>
      {pass.invoiceUrl && (
        <a className="order-action order-action--boxed" href={pass.invoiceUrl} rel="noreferrer">
          <span className="order-label">{t("club.pass.payNow")}</span>
          <ArrowRight className="order-icon" size={18} />
        </a>
      )}
      {pass.active &&
        (pass.left > 0 ? (
          <Redeem
            token={token}
            item={pass.itemLabel}
            onRedeemed={(at) => {
              setConfirmedAt(at);
              onChange();
            }}
          />
        ) : (
          <NextAllowance pass={pass} />
        ))}
      {pass.status === "canceled" ? <BackToClub /> : <Renewal token={token} pass={pass} onChange={onChange} />}
    </div>
  );
}

const DAY_MS = 86_400_000;
/** Used up: say when more comes instead of a bare 0 with no button. */
function NextAllowance({ pass }: { pass: PassData }) {
  const { effectiveLocale } = useCart();
  const { t } = useTranslation();
  // A membership ending this period has no next period, nor a next day after its last one
  // (a used-up daily pass was last redeemed today, so that stands in for now).
  const lastDay = pass.currentPeriodEnd - (pass.lastRedeemedAt ?? 0) < DAY_MS;
  const last = pass.cancelAtPeriodEnd && (pass.window === "month" || lastDay);
  if (last) return <p className="club-next">{t("club.code.usedUp")}</p>;
  const date = new Intl.DateTimeFormat(effectiveLocale, { dateStyle: "long" }).format(pass.currentPeriodEnd);
  return <p className="club-next">{t(`club.pass.next.${pass.window}`, { item: pass.itemLabel, date })}</p>;
}

function Redeem({ token, item, onRedeemed }: { token: string; item: string; onRedeemed: (at: number) => void }) {
  const { host } = useCart();
  const { t } = useTranslation();
  const trpc = useAppTrpc();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const redeem = useMutation(
    trpc.club.redeem.mutationOptions({
      onSuccess: (view) => {
        setOpen(false);
        setCode("");
        // Server time, so the confirmation shows when it was counted.
        if (view.lastRedeemedAt) onRedeemed(view.lastRedeemedAt);
      },
    }),
  );
  const error = errorCode(redeem.error);
  const failures: Record<string, string> = {
    USED_UP: "club.code.usedUp",
    TOO_MANY_REQUESTS: "reservations.errors.throttled",
  };
  const failure = failures[error] ?? "club.code.wrong";
  if (!open)
    return (
      <button type="button" className="pickup-submit" onClick={() => setOpen(true)}>
        {t("club.pass.redeem", { item })}
      </button>
    );
  return (
    <QmCodeInput
      value={code}
      status={codeStatus(redeem, error)}
      title={t("club.code.title")}
      hint={t("club.code.hint")}
      message={redeem.isError ? t(failure) : ""}
      inputLabel={t("club.code.title")}
      onQmInput={(event) => setCode(event.detail.value)}
      onQmComplete={(event) => redeem.mutate({ host, token, venueCode: event.detail.value })}
    />
  );
}

function Renewal({ token, pass, onChange }: { token: string; pass: PassData; onChange: () => void }) {
  const { host, effectiveLocale } = useCart();
  const { t } = useTranslation();
  const trpc = useAppTrpc();
  const cancel = useMutation(trpc.club.setCancel.mutationOptions({ onSuccess: onChange }));
  const date = new Intl.DateTimeFormat(effectiveLocale, { dateStyle: "long" }).format(pass.currentPeriodEnd);
  const ending = pass.cancelAtPeriodEnd;
  return (
    <>
      <p className="pickup-muted">{t(ending ? "club.pass.endsOn" : "club.pass.renewsOn", { date })}</p>
      <button
        type="button"
        className="order-action order-action--boxed"
        disabled={cancel.isPending}
        onClick={() => {
          if (ending || window.confirm(t("club.pass.cancelConfirm", { date })))
            cancel.mutate({ host, token, cancel: !ending });
        }}
      >
        {ending ? <Sparkles className="order-icon" size={18} /> : <X className="order-icon" size={18} />}
        <span className="order-label">{t(ending ? "club.pass.resume" : "club.pass.cancel")}</span>
      </button>
      {cancel.isError && <p role="alert">{t("club.error")}</p>}
    </>
  );
}

/** What staff glance at: a ticking clock and a moving ring can't be a screenshot from yesterday. */
function Confirmation({ at, item, onClose }: { at: number; item: string; onClose: () => void }) {
  const { effectiveLocale } = useCart();
  const { t } = useTranslation();
  const [now, setNow] = useState(at);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const clock = new Intl.DateTimeFormat(effectiveLocale, { timeStyle: "medium" }).format(now);
  const redeemedAt = new Intl.DateTimeFormat(effectiveLocale, { timeStyle: "short" }).format(at);
  return (
    <div className="pickup-stack club">
      <section className="club-confirm" role="status" aria-live="polite">
        <span className="club-confirm__ring" aria-hidden="true" />
        <strong className="club-confirm__item">{item}</strong>
        <span>{t("club.confirm.redeemedAt", { time: redeemedAt })}</span>
        <time className="club-confirm__clock">{clock}</time>
      </section>
      <button type="button" className="pickup-submit" onClick={onClose}>
        {t("club.confirm.done")}
      </button>
    </div>
  );
}

/** Qmenut's club template filled with the restaurant's legal details. */
export function ClubTerms() {
  const { host } = useCart();
  const { t } = useTranslation();
  const trpc = useAppTrpc();
  const plans = useQuery(trpc.club.plans.queryOptions({ host }));
  const legal = plans.data?.legal;
  if (!legal) return <p role="status">{plans.isPending ? "…" : t("club.error")}</p>;
  const holder = [legal.name, legal.taxId, legal.address].filter(Boolean).join(" · ");
  // ponytail: Spanish only until the lawyer-reviewed text needs translations.
  return (
    <article className="pickup-stack club club-terms" lang="es">
      <h1>Condiciones del club</h1>
      <p>
        El club lo ofrece <strong>{holder}</strong> (en adelante, el restaurante). Qmenut solo presta la plataforma
        técnica; el contrato es entre tú y el restaurante.
      </p>
      <h2>Qué incluye</h2>
      <p>
        Cada plan da derecho a la cantidad del producto indicada en su descripción, por día natural (hora de España) o
        por periodo de facturación mensual. Lo que no uses no se acumula. Se canjea en cualquier local del restaurante
        introduciendo en tu pase el código que te muestre el personal.
      </p>
      <h2>Pago y renovación</h2>
      <p>
        La cuota se cobra al darte de alta y se renueva automáticamente cada mes, con el mismo importe, hasta que
        canceles. El pago lo procesa Stripe por cuenta del restaurante. Si un cobro falla, el pase deja de canjear hasta
        que se pague.
      </p>
      <h2>Inicio inmediato y desistimiento</h2>
      <p>
        Al pagar pides que el servicio empiece de inmediato. Si lo usas durante los primeros 14 días, aceptas que el
        derecho de desistimiento no permite recuperar la parte ya disfrutada. Para desistir, escribe al restaurante.
      </p>
      <h2>Cancelación</h2>
      <p>
        Puedes cancelar cuando quieras desde tu pase. La cancelación tiene efecto al final del periodo ya pagado; hasta
        entonces el pase sigue funcionando. No hay reembolsos parciales salvo los que decida el restaurante.
      </p>
      <h2>Tu pase</h2>
      <p>
        El pase es personal y funciona en un dispositivo a la vez. Si pides el enlace de nuevo, el pase deja de
        funcionar en los demás dispositivos.
      </p>
      <h2>Contacto y datos</h2>
      <p>
        Tratamos tu correo para gestionar la membresía. Para cualquier consulta o para ejercer tus derechos:{" "}
        {legal.email ? <a href={`mailto:${legal.email}`}>{legal.email}</a> : holder}.
      </p>
    </article>
  );
}
