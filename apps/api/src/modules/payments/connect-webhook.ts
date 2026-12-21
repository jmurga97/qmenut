import { orders } from "@qmenut/db/schema/ordering";
import { restaurantStripeAccounts as accounts } from "@qmenut/db/schema/restaurants";
import { eq } from "drizzle-orm";

import { statusFor } from "./get-payments-account";
import { StripeProvider } from "../../lib/stripe/stripe-provider";
import { join, syncSubscription } from "../club/club";
import { reconcile } from "../ordering/stripe-checkout";

import type { OrderContext } from "../ordering/messages";
import type Stripe from "stripe";

const provider = StripeProvider.getInstance();

/** Events from restaurants' connected accounts: account status, pickup order payments and club memberships. */
export async function connectWebhook(ctx: OrderContext & { request: Request }) {
  const { request, env } = ctx;
  const secret = env.STRIPE_CONNECT_WEBHOOK_SECRET;
  if (!secret) return new Response(null, { status: 503 });
  const stripe = provider.getClient(env);
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      await request.text(),
      request.headers.get("stripe-signature") ?? "",
      secret,
      undefined,
      provider.getWebhookCryptoProvider(),
    );
  } catch {
    return new Response(null, { status: 400 });
  }
  const account = event.account;
  if (!account) return new Response(null, { status: 200 });
  await syncAccount(ctx, { event, account });
  if (event.type === "checkout.session.completed" && event.data.object.metadata?.kind === "club")
    await join(ctx, { session: event.data.object, account });
  if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted")
    await syncSubscription(ctx, event.data.object);
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.expired")
    await settleOrder(ctx, { session: event.data.object, account, eventId: event.id });
  return new Response(null, { status: 200 });
}

async function syncAccount({ db, env }: OrderContext, { event, account }: { event: Stripe.Event; account: string }) {
  const match = eq(accounts.stripeAccountId, account);
  if (event.type === "account.application.deauthorized") await db.delete(accounts).where(match);
  if (event.type !== "account.updated" || event.data.object.id !== account) return;
  const current = await db.select().from(accounts).where(match).get();
  if (!current) return;
  const stripe = provider.getClient(env);
  const details = await stripe.v2.core.accounts.retrieve(account, { include: ["configuration.merchant"] });
  await db
    .update(accounts)
    .set({ status: statusFor(details), updatedAt: Date.now() })
    .where(match);
}

async function settleOrder(
  ctx: OrderContext,
  { session, account, eventId }: { session: Stripe.Checkout.Session; account: string; eventId: string },
) {
  const id = session.metadata?.orderId;
  const order = id ? await ctx.db.select().from(orders).where(eq(orders.id, id)).get() : null;
  if (order && order.stripeAccountId !== account) console.error("Connect account mismatch", eventId);
  else if (order?.status === "awaiting_payment") await reconcile(ctx, { order, session });
}
