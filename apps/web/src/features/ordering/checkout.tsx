import { getLocalDayAndMinute } from "@qmenut/db/domain/local-time";
import { availableAt, reportedAmount, reportedKinds, reportedMethodNames } from "@qmenut/db/domain/ordering";
import { QmCartLine } from "@qmenut/ui/components/qm-cart-line/react";
import {
  ArrowRight,
  Banknote,
  Clock,
  CreditCard,
  Landmark,
  MapPin,
  Smartphone,
  Trash2,
  User,
  Wallet,
} from "@qmenut/ui/icons";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { track } from "~/lib/analytics/posthog";
import { useAppTrpc } from "~/shared/hooks/use-app-trpc";
import { Quantity } from "~/shared/ordering/cart";
import { handedOver, isRecord, saveLocal, useCart, useLocal, useSavedOrders } from "~/shared/ordering/cart-state";
import { ALLERGEN_META, isAllergenCode } from "~/shared/public-menu/allergens";

import { OrderHistory } from "./history";

import type { ReportedKind } from "@qmenut/db/domain/ordering";
import type { QmIcon } from "@qmenut/ui/icons";
import type { SubmitEvent } from "react";
import type { RouterOutputs } from "~/lib/trpc-client";
import type { Handed } from "~/shared/ordering/cart-state";

type Cart = ReturnType<typeof useCart>;
type OrderingStatus = RouterOutputs["ordering"]["status"];
const DEFAULT_TIME_ZONE = "Europe/Madrid";
type Contact = { name: string; phone: string; email: string };
interface History {
  contact: Contact;
}
const text = (value: unknown) => (typeof value === "string" ? value : undefined);
/** The contact the guest asked this device to remember; older versions kept an object without it. */
function parseRemembered(stored: unknown): Partial<Contact> | null {
  if (!isRecord(stored)) return null;
  const contact = isRecord(stored.contact) ? stored.contact : {};
  return { name: text(contact.name), phone: text(contact.phone), email: text(contact.email) };
}
function Allergens({ codes }: { codes: string[] }) {
  const { t } = useTranslation();
  return (
    <div className="pickup-allergens">
      {codes.map((code) => {
        if (!isAllergenCode(code)) return null;
        const { Icon } = ALLERGEN_META[code];
        return (
          <span key={code}>
            <Icon size={15} />
            {t(`allergens.${code}`)}
          </span>
        );
      })}
    </div>
  );
}

const ERROR_KEYS: Record<string, string> = {
  PRICE_CHANGED: "order.changed",
  UNAVAILABLE: "order.unavailable",
  CLOSED: "order.closed",
  PAYMENT_UNAVAILABLE: "order.closed",
};
function errorKey(error: { message: string; data?: { code?: string } | null }) {
  if (error.data?.code === "TOO_MANY_REQUESTS") return "reservations.errors.throttled";
  return ERROR_KEYS[error.message] ?? "order.error";
}

/** The chosen pickup time, or null once it is no longer offered. */
function pickupChoice(state: OrderingStatus | undefined, slot: string) {
  const selected = slot || (state?.asap ? "asap" : String(state?.slots[0] ?? ""));
  const at = selected === "asap" ? state?.asap : Number(selected);
  const offered = selected === "asap" || state?.slots.includes(Number(selected));
  return { selected, at: offered && at ? at : null };
}
const PAYMENT_ICONS: Record<string, QmIcon> = {
  in_person: Banknote,
  online: CreditCard,
  pago_movil: Smartphone,
  zelle: Landmark,
  binance: Wallet,
};
/** A payment method as a selectable card; the icon hides on word-only themes. */
function PaymentChoice(props: { value: string; label: string; checked: boolean; choose: (value: string) => void }) {
  const Icon = PAYMENT_ICONS[props.value];
  return (
    <label>
      <input
        type="radio"
        name="payment"
        value={props.value}
        checked={props.checked}
        onChange={() => props.choose(props.value)}
      />
      {props.label}
      {Icon && <Icon className="order-icon" size={20} />}
    </label>
  );
}
interface Reported {
  kind: ReportedKind;
  details: Record<string, string>;
  due: { amount: number; currency: string };
}
/** The details the guest pays to, the amount to send and the reference staff will look for. */
function ReportedPayment({ method, locale }: { method: Reported; locale: string }) {
  const { t } = useTranslation();
  const amount = new Intl.NumberFormat(locale, { style: "currency", currency: method.due.currency }).format(
    method.due.amount / 100,
  );
  return (
    <div className="pickup-stack">
      <p>{t("order.reported.send", { amount, method: reportedMethodNames[method.kind] })}</p>
      {Object.entries(method.details).map(([field, value]) => (
        <div key={field} className="pickup-row">
          <span>{t(`order.reported.${field}`)}</span>
          <strong>{value}</strong>
        </div>
      ))}
      <label>
        {t(`order.reported.reference.${method.kind}`)}
        <input
          required
          name="reference"
          minLength={4}
          maxLength={40}
          autoComplete="off"
          inputMode={method.kind === "zelle" ? "text" : "numeric"}
          enterKeyHint="done"
        />
      </label>
    </div>
  );
}
/** The methods the restaurant takes, the one in use (the guest's pick or the first offered) and whether it can be paid. */
function resolvePayment(props: {
  state: OrderingStatus | undefined;
  menu: Cart["menu"];
  total: number;
  method: string;
}) {
  const { state, menu, total, method } = props;
  const reported = reportedKinds.flatMap((kind): Reported[] => {
    const details = state?.reported?.[kind];
    const currency = menu?.sourceCurrency ?? "";
    const due = details && reportedAmount({ kind, total, currency, rate: menu?.vesExchangeRate ?? null });
    return due ? [{ kind, details, due }] : [];
  });
  const fallback = state?.payOnline ? "online" : (reported[0]?.kind ?? "in_person");
  const option = method || (state?.payInPerson ? "in_person" : fallback);
  const chosen = reported.find((r) => r.kind === option);
  const payable = chosen ?? (option === "online" ? state?.payOnline : state?.payInPerson);
  return { reported, option, chosen, payable };
}
function PickupFields(props: {
  state: OrderingStatus | undefined;
  branch: Cart["branch"];
  locale: string;
  selected: string;
  choose: (slot: string) => void;
  closed: boolean;
}) {
  const { t } = useTranslation();
  const { state, branch, locale, selected, choose, closed } = props;
  const timeZone = branch?.timeZone ?? DEFAULT_TIME_ZONE;
  const time = (at: number) =>
    new Intl.DateTimeFormat(locale, { timeZone, hour: "2-digit", minute: "2-digit" }).format(at);
  return (
    <fieldset>
      <legend>
        <Clock className="order-icon" size={20} />
        {t("order.pickup")}
      </legend>
      <div className="pickup-place">
        <MapPin className="order-icon" size={18} />
        <div>
          <strong>{branch?.name}</strong>
          <div className="pickup-muted">{branch?.address}</div>
        </div>
      </div>
      {state && (state.asap || state.slots.length > 0) ? (
        <select aria-label={t("order.pickup")} value={selected} onChange={(e) => choose(e.target.value)}>
          {state.asap && (
            <option value="asap">
              {t("order.asap")} · ≈ {time(state.asap)}
            </option>
          )}
          {state.slots.map((v) => (
            <option key={v} value={v}>
              {time(v)}
            </option>
          ))}
        </select>
      ) : null}
      {closed && <p role="alert">{t(state?.paused ? "order.paused" : "order.closed")}</p>}
    </fieldset>
  );
}
function ContactFields({ remembered, locale }: { remembered: Partial<Contact> | null; locale: Cart["locale"] }) {
  const { t } = useTranslation();
  return (
    <fieldset>
      <legend>
        <User className="order-icon" size={20} />
        {t("reservations.contact.title")}
      </legend>
      {(["name", "phone", "email"] as const).map((field) => {
        const type = { name: "text", phone: "tel", email: "email" }[field];
        return (
          <label key={field}>
            {t(`reservations.contact.${field}`)}
            <input
              required
              type={type}
              name={field}
              autoComplete={field === "phone" ? "tel" : field}
              enterKeyHint="next"
              defaultValue={remembered?.[field]}
              maxLength={{ name: 80, phone: 24, email: 254 }[field]}
              minLength={field === "phone" ? 6 : 1}
            />
          </label>
        );
      })}
      <label>
        {t("order.note")}
        <textarea name="note" maxLength={200} />
      </label>
      <label>
        <input type="checkbox" name="remember" defaultChecked={Boolean(remembered)} />
        {t("order.remember")}
      </label>
      <Link to="/{-$locale}/privacidad" params={{ locale }}>
        {t("reservations.review.privacyLink")}
      </Link>
    </fieldset>
  );
}
function PaymentFields(props: {
  state: OrderingStatus | undefined;
  payment: ReturnType<typeof resolvePayment>;
  choose: (method: string) => void;
  locale: string;
}) {
  const { t } = useTranslation();
  const { state, payment, choose, locale } = props;
  const { reported, option, chosen } = payment;
  return (
    <fieldset>
      <legend>
        <CreditCard className="order-icon" size={20} />
        {t("order.payment")}
      </legend>
      {state?.payInPerson && (
        <PaymentChoice value="in_person" label={t("order.inPerson")} checked={option === "in_person"} choose={choose} />
      )}
      {state?.payOnline && (
        <PaymentChoice value="online" label={t("order.online")} checked={option === "online"} choose={choose} />
      )}
      {reported.map(({ kind }) => (
        <PaymentChoice
          key={kind}
          value={kind}
          label={reportedMethodNames[kind]}
          checked={option === kind}
          choose={choose}
        />
      ))}
      {chosen && <ReportedPayment method={chosen} locale={locale} />}
    </fieldset>
  );
}
function goToCheckout({ url, key, handed }: { url: string; key: string; handed: Handed }) {
  saveLocal(handedOver(key), handed);
  saveLocal(key, []);
  window.location.assign(url);
}

export function Checkout() {
  const { t } = useTranslation();
  const cart = useCart();
  const { host, branch, locale, lines, format, total, effectiveLocale, key } = cart;
  const historyKey = `${key}:remember`;
  const remembered = useLocal(historyKey, parseRemembered);
  const saved = useSavedOrders();
  const trpc = useAppTrpc();
  const navigate = useNavigate();
  const status = useQuery(trpc.ordering.status.queryOptions({ host }, { refetchInterval: 15_000 }));
  const [slot, setSlot] = useState("");
  const [method, setMethod] = useState("");
  const place = useMutation(trpc.ordering.place.mutationOptions());
  const [message, setMessage] = useState("");
  const state = status.data;
  const timeZone = branch?.timeZone ?? DEFAULT_TIME_ZONE;
  const { selected, at } = pickupChoice(state, slot);
  const local = at ? getLocalDayAndMinute({ timeZone, nowMs: at }) : null;
  const offHours = (dish: (typeof lines)[number]["dish"]) => local !== null && !availableAt(dish, local);
  const unavailable = lines.some((l) => !l.price || offHours(l.dish));
  const payment = resolvePayment({ state, menu: cart.menu, total, method });
  const { option, chosen, payable } = payment;
  const closed = !state?.enabled || state.paused || !at;
  const sending = place.isPending || place.isSuccess;
  const submitLabel = option === "online" ? "order.pay" : "order.send";

  function sent(
    {
      token,
      number,
      pickupAt,
      checkoutUrl,
    }: { token: string; number: number | null; pickupAt: number; checkoutUrl: string | null },
    history: History | null,
  ) {
    // Every order is remembered on the device (token only) so the guest can get back to it; the checkbox is contact data.
    saved.save({ token, number: number ?? undefined, pickupAt });
    saveLocal(historyKey, history);
    if (checkoutUrl) return goToCheckout({ url: checkoutUrl, key, handed: { token, items: cart.items } });
    track("order_sent", { payment_option: option });
    saveLocal(key, []);
    void navigate({ to: "/{-$locale}/pedido/$token", params: { locale, token }, replace: true });
  }
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (closed || sending || unavailable || !payable || !at) return;
    const data = new FormData(event.currentTarget);
    const field = (name: string) => {
      const value = data.get(name);
      return typeof value === "string" ? value : "";
    };
    const contact = { name: field("name"), phone: field("phone"), email: field("email") };
    const history = data.has("remember") ? { contact } : null;
    setMessage("");
    track("checkout_started", { payment_option: option });
    place.mutate(
      {
        host,
        contact,
        payment: chosen
          ? { option: "reported", method: chosen.kind, reference: field("reference") }
          : { option: option === "online" ? "online" : "in_person" },
        note: field("note"),
        locale: effectiveLocale,
        expectedTotal: total,
        fulfillment: "pickup",
        lines: cart.items,
        pickup: selected === "asap" ? { kind: "asap" } : { kind: "at", at },
      },
      {
        onSuccess: (result) => sent(result, history),
        onError: (error) => {
          setMessage(t(errorKey(error)));
          void Promise.all([cart.refresh(), status.refetch()]);
        },
      },
    );
  }
  return (
    <div className="pickup-stack">
      {lines.length > 0 && (
        <form className="pickup-stack" onSubmit={submit}>
          <div className="pickup-lines">
            {lines.map(({ dish, line, price }, index) => (
              <QmCartLine
                key={`${dish.id}-${index}`}
                name={dish.name}
                amount={price ? format(price.lineTotal) : "—"}
                choices={price?.choices.map((c) => c.option).join(" · ")}
              >
                <Allergens codes={dish.allergens.map((a) => a.code)} />
                {(!price || offHours(dish)) && <p role="alert">{t("order.unavailable")}</p>}
                <div className="pickup-cart-actions">
                  <Quantity quantity={line.quantity} set={(n) => cart.change(index, n)} />
                  <button
                    type="button"
                    className="order-action"
                    aria-label={`${t("order.remove")} · ${dish.name}`}
                    onClick={() => cart.change(index, 0)}
                  >
                    <Trash2 className="order-icon" size={18} />
                    <span className="order-label">{t("order.remove")}</span>
                  </button>
                </div>
              </QmCartLine>
            ))}
          </div>
          <PickupFields
            state={state}
            branch={branch}
            locale={effectiveLocale}
            selected={selected}
            choose={setSlot}
            closed={closed && !status.isPending}
          />
          <ContactFields remembered={remembered} locale={locale} />
          <PaymentFields state={state} payment={payment} choose={setMethod} locale={effectiveLocale} />
          <div className="pickup-checkout">
            {message && <p role="alert">{message}</p>}
            <div className="pickup-row pickup-summary">
              <span>{t("order.total")}</span>
              <strong>{format(total)}</strong>
            </div>
            <button type="submit" className="pickup-submit" disabled={closed || sending || unavailable || !payable}>
              {t(sending ? "reservations.review.sending" : submitLabel)}
              {!sending && <ArrowRight className="order-icon" size={18} />}
            </button>
          </div>
        </form>
      )}
      {/* The cart comes first while it has dishes; past orders sit under it. */}
      <OrderHistory titled={lines.length > 0} />
    </div>
  );
}
