import { branchOrdering } from "@qmenut/db/repositories/ordering.repository";
import * as Sentry from "@sentry/cloudflare";

import { sendEmail } from "../../lib/email/email";
import { orderEmail } from "../../lib/email/guest-emails";
import { emitNotification, resolveNotifications } from "../notifications/emit-notification";

import type { RuntimeEnv } from "../../config/env/schema";
import type { OrderEmailKind } from "../../lib/email/guest-emails";
import type { DrizzleDb } from "@qmenut/db/client";
import type { Order } from "@qmenut/db/repositories/ordering.repository";

export interface OrderContext {
  db: DrizzleDb;
  env: RuntimeEnv;
}
const encoder = new TextEncoder();
function hex(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, "0")).join("");
}
export async function tokenHash(token: string) {
  return hex(await crypto.subtle.digest("SHA-256", encoder.encode(token)));
}
// A delayed Checkout webhook must be able to recreate the link without keeping a bearer token in D1.
export async function orderToken(env: RuntimeEnv, id: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(env.LOYALTY_TOKEN_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return hex(await crypto.subtle.sign("HMAC", key, encoder.encode(`pickup:v1:${id}`)));
}
export function orderPath(locale: string, token: string) {
  return `/${locale}/pedido/${token}`;
}
const emailed = ["received", "time-changed", "ready", "rejected", "expired", "cancelled"] as const;
const isEmailed = (kind: string): kind is OrderEmailKind => emailed.some((item) => item === kind);

function moneyBack({ paymentOption, refundedAt }: Order) {
  if (refundedAt) return "refunded";
  if (paymentOption === "online") return "released";
  return paymentOption === "reported" ? "reported" : null;
}
export async function announce(
  ctx: OrderContext,
  {
    order,
    moved = false,
    paused = false,
    handledBy = null,
  }: { order: Order; moved?: boolean; paused?: boolean; handledBy?: string | null },
) {
  try {
    const { db, env } = ctx;
    const { branchId, restaurantId, id: subjectId, status, number } = order;
    if (status !== "received")
      await resolveNotifications({ db, type: "order.received", subjectIds: [subjectId], handledBy, outcome: status });
    const info = await branchOrdering(db, branchId);
    if (!info) return;
    const time = new Intl.DateTimeFormat("es-ES", {
      timeZone: info.timeZone,
      hour: "2-digit",
      minute: "2-digit",
    }).format(order.pickupAt);
    const total = new Intl.NumberFormat(order.locale, { style: "currency", currency: order.currency }).format(
      order.total / 100,
    );
    const event = { branchId, restaurantId, subjectId };
    if (status === "received") {
      await emitNotification({
        ...ctx,
        event: {
          ...event,
          type: "order.received",
          facts: { number, summary: `#${number} · ${total} · ${time}` },
        },
      });
    }
    if (paused) await emitNotification({ ...ctx, event: { ...event, type: "ordering.paused", facts: {} } });
    if (order.cancelledBy === "guest") {
      await emitNotification({
        ...ctx,
        event: { ...event, type: "order.cancelled", facts: { number, summary: `#${number}` } },
      });
      return;
    }
    const kind = moved ? "time-changed" : status;
    if (!isEmailed(kind)) return;
    const manageUrl = `https://${info.branch.customDomain}${orderPath(order.locale, await orderToken(env, subjectId))}`;
    const { name: branchName, phone: branchPhone } = info.branch;
    const { locale, contactEmail: to } = order;
    const email = orderEmail(kind, {
      locale,
      branchName,
      branchPhone,
      number,
      time,
      total,
      manageUrl,
      money: moneyBack(order),
    });
    await sendEmail(env, { to, ...email });
  } catch (error) {
    Sentry.captureException(error, { tags: { module: "ordering" } });
  }
}
