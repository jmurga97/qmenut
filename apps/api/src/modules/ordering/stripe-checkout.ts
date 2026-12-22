import { nextNumber } from "@qmenut/db/repositories/ordering.repository";
import { orders } from "@qmenut/db/schema/ordering";
import * as Sentry from "@sentry/cloudflare";
import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";

import { announce, orderPath } from "./messages";
import { StripeProvider } from "../../lib/stripe/stripe-provider";

import type { OrderContext } from "./messages";
import type { Order, PricedLine } from "@qmenut/db/repositories/ordering.repository";
import type Stripe from "stripe";

const provider = StripeProvider.getInstance();
/** qmenut's cut of each online pickup payment, taken from the restaurant's account on capture. */
const PLATFORM_FEE_RATE = 0.04;
export const locales = ["es", "en", "it", "fr", "de", "ru", "pt", "pl", "nl", "zh"] as const;
export async function checkout(
  ctx: OrderContext,
  { order, host, token, lines }: { order: Order; host: string; token: string; lines: PricedLine[] },
) {
  const stripeAccount = order.stripeAccountId;
  if (!stripeAccount) throw new TRPCError({ code: "PRECONDITION_FAILED" });
  if (stripeAccount === "local") return simulatedPayment(order.locale, token);
  const metadata = { orderId: order.id };
  const session = await provider.getClient(ctx.env).checkout.sessions.create(
    {
      mode: "payment",
      allowed_payment_method_types: ["card"],
      customer_email: order.contactEmail,
      locale: locales.find((l) => l === order.locale) ?? "auto",
      metadata,
      payment_intent_data: {
        capture_method: "manual",
        metadata,
        application_fee_amount: Math.round(order.total * PLATFORM_FEE_RATE),
      },
      // Both land on the status page: it settles a payment, or offers to resume or discard an unpaid one.
      success_url: `https://${host}${orderPath(order.locale, token)}`,
      cancel_url: `https://${host}${orderPath(order.locale, token)}`,
      expires_at: Math.ceil(Date.now() / 1000) + 1810,
      line_items: lines.map((line) => ({
        quantity: line.quantity,
        price_data: {
          unit_amount: line.unitPrice,
          currency: order.currency.toLowerCase(),
          product_data: { name: [line.name, ...line.choices.map((c) => c.option)].join(" · ").slice(0, 250) },
        },
      })),
    },
    { stripeAccount, idempotencyKey: `order-checkout:${order.id}` },
  );
  if (!session.url) throw new TRPCError({ code: "BAD_GATEWAY" });
  await ctx.db.update(orders).set({ stripeCheckoutSessionId: session.id }).where(eq(orders.id, order.id));
  return session.url;
}
function simulatedPayment(locale: string, token: string) {
  return `/${locale}/pedido/pago-simulado?order=${token}`;
}
function awaiting(order: Order) {
  return and(eq(orders.id, order.id), eq(orders.status, "awaiting_payment"));
}
export async function authorize(ctx: OrderContext, { order, intent }: { order: Order; intent: string }) {
  const now = Date.now();
  const updated = await ctx.db
    .update(orders)
    .set({
      status: "received",
      number: nextNumber(order),
      stripePaymentIntentId: intent,
      updatedAt: now,
      expiresAt: now + 600_000,
    })
    .where(awaiting(order))
    .returning()
    .get();
  if (updated) await announce(ctx, { order: updated });
}
export async function reconcile(
  ctx: OrderContext,
  { order, session }: { order: Order; session: Stripe.Checkout.Session },
) {
  const stripeAccount = order.stripeAccountId;
  if (!stripeAccount || order.stripeCheckoutSessionId !== session.id || session.metadata?.orderId !== order.id) return;
  if (session.status === "expired") {
    await ctx.db.delete(orders).where(awaiting(order));
    return;
  }
  if (session.status !== "complete" || typeof session.payment_intent !== "string") return;
  const intent = await provider
    .getClient(ctx.env)
    .paymentIntents.retrieve(session.payment_intent, {}, { stripeAccount });
  if (
    intent.status === "requires_capture" &&
    intent.amount_capturable === order.total &&
    intent.currency === order.currency.toLowerCase() &&
    intent.metadata.orderId === order.id
  ) {
    await authorize(ctx, { order, intent: intent.id });
  } else if (intent.status === "canceled") await ctx.db.delete(orders).where(awaiting(order));
}
export async function sweepCheckout(ctx: OrderContext, order: Order) {
  if (!order.stripeCheckoutSessionId || !order.stripeAccountId || order.stripeAccountId === "local") {
    await ctx.db.delete(orders).where(awaiting(order));
    return null;
  }
  const session = await provider
    .getClient(ctx.env)
    .checkout.sessions.retrieve(order.stripeCheckoutSessionId, {}, { stripeAccount: order.stripeAccountId });
  await reconcile(ctx, { order, session });
  return session;
}

/**
 * The guest is back from Checkout: settle the payment now rather than wait for the webhook or the sweep.
 * A session still open means it went unpaid; its URL lets the guest resume it.
 */
export async function refreshCheckout(ctx: OrderContext, { order, token }: { order: Order; token: string }) {
  if (order.status !== "awaiting_payment") return { order, checkoutUrl: null };
  if (order.stripeAccountId === "local") return { order, checkoutUrl: simulatedPayment(order.locale, token) };
  if (!order.stripeCheckoutSessionId) return { order, checkoutUrl: null };
  try {
    const session = await sweepCheckout(ctx, order);
    const fresh = await ctx.db.select().from(orders).where(eq(orders.id, order.id)).get();
    const open = fresh?.status === "awaiting_payment" && session?.status === "open";
    return { order: fresh, checkoutUrl: open ? session.url : null };
  } catch (error) {
    Sentry.captureException(error, { tags: { module: "ordering" } });
    return { order, checkoutUrl: null };
  }
}
/** The guest backed out of Checkout: close the session so it can't be paid later, then drop the order. */
export async function abandonCheckout(ctx: OrderContext, order: Order) {
  const { stripeCheckoutSessionId: id, stripeAccountId: stripeAccount } = order;
  // Expiring fails once the session completed or expired; the sweep then settles whichever it was.
  if (id && stripeAccount && stripeAccount !== "local")
    await provider
      .getClient(ctx.env)
      .checkout.sessions.expire(id, {}, { stripeAccount })
      .catch(() => null);
  await sweepCheckout(ctx, order);
}

/** Unknown network outcomes keep the claim for retry. A definitively lost hold ends the order. */
export async function settle(ctx: OrderContext, order: Order) {
  if (order.paymentOption !== "online" || order.stripeAccountId === "local") return true;
  const { stripeAccountId: stripeAccount, stripePaymentIntentId: id, pendingAction: action } = order;
  if (!stripeAccount || !id) throw new TRPCError({ code: "PRECONDITION_FAILED" });
  const stripe = provider.getClient(ctx.env);
  const options = { stripeAccount, idempotencyKey: `${action}:${order.id}` };
  if (order.paidAt) {
    const refund = await stripe.refunds.create({ payment_intent: id, refund_application_fee: true }, options);
    if (refund.status === "failed" || refund.status === "canceled") throw new TRPCError({ code: "BAD_GATEWAY" });
    return true;
  }
  try {
    if (action !== "accept") {
      await stripe.paymentIntents.cancel(id, {}, options);
      return true;
    }
    const result = await stripe.paymentIntents.capture(id, {}, options);
    if (result.status !== "succeeded") throw new TRPCError({ code: "BAD_GATEWAY" });
  } catch (error) {
    const intent = await stripe.paymentIntents.retrieve(id, {}, { stripeAccount });
    if (intent.status === "canceled") return action !== "accept";
    if (intent.status !== "succeeded" || action !== "accept") throw error;
  }
  return true;
}
