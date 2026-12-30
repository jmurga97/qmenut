import { createDb } from "@qmenut/db/client";
import { branchOrderingSettings as settings, orders } from "@qmenut/db/schema/ordering";
import { TRPCError } from "@trpc/server";
import { and, eq, gt, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";

import { announce } from "./messages";
import { settle, sweepCheckout } from "./stripe-checkout";
import { captureException } from "../../lib/observability";

import type { OrderContext } from "./messages";
import type { RuntimeEnv } from "../../config/env/schema";
import type { Order } from "@qmenut/db/repositories/ordering.repository";

type Claim = NonNullable<Order["pendingAction"]>;
export type Action = Claim | "markReady" | "markCollected" | "markNotCollected";
const nextStatus = {
  accept: "accepted",
  reject: "rejected",
  expire: "expired",
  guestCancel: "cancelled",
  cancel: "cancelled",
  markReady: "ready",
  markCollected: "collected",
  markNotCollected: "not_collected",
} as const;
const from: Record<Action, Order["status"][]> = {
  accept: ["received"],
  reject: ["received"],
  expire: ["received"],
  guestCancel: ["received"],
  cancel: ["accepted", "ready"],
  markReady: ["accepted"],
  markCollected: ["ready"],
  markNotCollected: ["ready"],
};
function conflict(): never {
  throw new TRPCError({ code: "CONFLICT" });
}

export async function transition(
  ctx: OrderContext,
  { order, action, pickupAt, handledBy }: { order: Order; action: Action; pickupAt?: number; handledBy?: string },
) {
  const { db } = ctx;
  const now = Date.now();
  const deadline = action === "expire" ? lte(orders.expiresAt, now) : gt(orders.expiresAt, now);
  const allowed = and(
    eq(orders.id, order.id),
    eq(orders.branchId, order.branchId),
    eq(orders.status, order.status),
    inArray(orders.status, from[action]),
    isNull(orders.pendingAction),
    order.status === "received" ? deadline : undefined,
  );
  if (action === "markReady" || action === "markCollected" || action === "markNotCollected") {
    const row = await db
      .update(orders)
      .set({
        status: nextStatus[action],
        updatedAt: now,
        readyAt: action === "markReady" ? now : order.readyAt,
        closedAt: action === "markReady" ? null : now,
        paidAt: action === "markCollected" ? (order.paidAt ?? now) : order.paidAt,
      })
      .where(allowed)
      .returning()
      .get();
    if (!row) conflict();
    if (action === "markReady") await announce(ctx, { order: row });
    return;
  }
  const claimed = await db
    .update(orders)
    .set({ pendingAction: action, pendingPickupAt: pickupAt ?? null, updatedAt: now })
    .where(allowed)
    .returning()
    .get();
  if (!claimed) conflict();
  await finish(ctx, { order: claimed, handledBy });
}

/** Accepting a reported order means staff found the payment. Only Stripe refunds; reported money goes back by hand. */
function money({ order, accepted, now }: { order: Order; accepted: boolean; now: number }) {
  return {
    paidAt: accepted && order.paymentOption !== "in_person" ? now : order.paidAt,
    refundedAt: order.paidAt && order.paymentOption === "online" ? now : null,
  };
}
async function finish(ctx: OrderContext, { order, handledBy }: { order: Order; handledBy?: string }) {
  const action = order.pendingAction;
  if (!action) conflict();
  const valid = await settle(ctx, order);
  const now = Date.now();
  const status = valid ? nextStatus[action] : "cancelled";
  const accepted = status === "accepted";
  const moved = accepted && order.pendingPickupAt !== null && order.pendingPickupAt !== order.pickupAt;
  const by = action === "guestCancel" ? "guest" : "staff";
  const update = ctx.db
    .update(orders)
    .set({
      status,
      updatedAt: now,
      pendingAction: null,
      pendingPickupAt: null,
      pickupAt: moved ? (order.pendingPickupAt ?? order.pickupAt) : order.pickupAt,
      isAsap: moved ? false : order.isAsap,
      acceptedAt: accepted ? now : order.acceptedAt,
      closedAt: accepted ? null : now,
      ...money({ order, accepted, now }),
      cancelledBy: status === "cancelled" ? by : null,
    })
    .where(and(eq(orders.id, order.id), eq(orders.status, order.status), eq(orders.pendingAction, action)))
    .returning();
  const expired = action === "expire";
  const counter = expiryCounter(ctx, { branchId: order.branchId, action, now });
  const [[row], [branch]] = await ctx.db.batch([update, counter]);
  if (!row) conflict();
  await announce(ctx, {
    order: row,
    moved,
    paused: expired && branch?.pausedAt === now && branch.pausedBy === "auto",
    handledBy,
  });
  if (!valid) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "PAYMENT_EXPIRED" });
}
export async function expireDue(ctx: OrderContext, branchId?: string) {
  const now = Date.now();
  const ready = or(
    and(eq(orders.status, "received"), lte(orders.expiresAt, now), isNull(orders.pendingAction)),
    and(isNotNull(orders.pendingAction), lte(orders.updatedAt, now - 60_000)),
    branchId ? undefined : and(eq(orders.status, "awaiting_payment"), lte(orders.createdAt, now - 35 * 60_000)),
  );
  const due = await ctx.db
    .select()
    .from(orders)
    .where(and(branchId ? eq(orders.branchId, branchId) : undefined, ready))
    .orderBy(orders.updatedAt)
    .limit(25);
  for (const order of due) {
    await processDue(ctx, order);
  }
}
async function processDue(ctx: OrderContext, order: Order) {
  try {
    if (order.pendingAction) await finish(ctx, { order });
    else if (order.status === "awaiting_payment") await sweepCheckout(ctx, order);
    else await transition(ctx, { order, action: "expire" });
  } catch (error) {
    if (!(error instanceof TRPCError && error.code === "CONFLICT")) captureException(error, { module: "ordering" });
  }
}
export function runOrderingJobs(env: RuntimeEnv) {
  return expireDue({ env, db: createDb(env.DB) });
}

function expiryCounter(ctx: OrderContext, { branchId, action, now }: { branchId: string; action: Claim; now: number }) {
  const expired = action === "expire";
  const pause = sql`${settings.consecutiveExpired}>=1 and ${settings.pausedAt} is null`;
  // changes() refers to the previous statement in this D1 batch, even when two retry workers race.
  return ctx.db
    .update(settings)
    .set(
      expired
        ? {
            consecutiveExpired: sql`${settings.consecutiveExpired}+1`,
            pausedAt: sql`case when ${pause} then ${now} else ${settings.pausedAt} end`,
            pausedBy: sql`case when ${pause} then 'auto' else ${settings.pausedBy} end`,
          }
        : { consecutiveExpired: 0 },
    )
    .where(
      and(
        eq(settings.branchId, branchId),
        sql`changes()=1`,
        sql`${Number(expired || action === "accept" || action === "reject")}=1`,
      ),
    )
    .returning();
}
