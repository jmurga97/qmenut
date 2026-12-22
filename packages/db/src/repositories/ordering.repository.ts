import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";

import { branches, branchSchedules } from "../schema/branches";
import { categories } from "../schema/menu";
import { branchOrderingSettings as settings, orderLines, orders } from "../schema/ordering";
import { restaurants, restaurantStripeAccounts } from "../schema/restaurants";

import type { DrizzleDb } from "../client";
import type { priceLine } from "../domain/ordering";

export type Order = typeof orders.$inferSelect;
export type PricedLine = NonNullable<ReturnType<typeof priceLine>>;
export async function branchOrdering(db: DrizzleDb, branchId: string) {
  return db
    .select({
      settings,
      branch: branches,
      country: restaurants.countryCode,
      timeZone: restaurants.timezone,
      account: restaurantStripeAccounts,
    })
    .from(branches)
    .innerJoin(restaurants, eq(restaurants.id, branches.restaurantId))
    .leftJoin(settings, eq(settings.branchId, branches.id))
    .leftJoin(restaurantStripeAccounts, eq(restaurantStripeAccounts.restaurantId, branches.restaurantId))
    .where(and(eq(branches.id, branchId), isNull(branches.deletedAt), isNull(restaurants.deletedAt)))
    .get();
}
export function hours(db: DrizzleDb, branchId: string) {
  return db.select().from(branchSchedules).where(eq(branchSchedules.branchId, branchId)).all();
}
export function orderingCategories(db: DrizzleDb, branchId: string) {
  return db
    .select()
    .from(categories)
    .where(and(eq(categories.branchId, branchId), isNull(categories.deletedAt)))
    .orderBy(categories.position)
    .all();
}
export async function publicOrdering(db: DrizzleDb, branchId: string) {
  const row = await db.select().from(settings).where(eq(settings.branchId, branchId)).get();
  if (!row?.accessGranted || !row.isEnabled) return { enabled: false, closedCategoryIds: [] as string[] };
  const rows = await orderingCategories(db, branchId);
  return { enabled: true, closedCategoryIds: rows.filter((c) => c.closedForOrdering).map((c) => c.id) };
}

/** Numbers count only orders staff have seen, per branch and local day. */
export function nextNumber({ branchId, localDay }: { branchId: string; localDay: string }) {
  return sql<number>`(select coalesce(max(number),0)+1 from orders where branch_id=${branchId} and local_day=${localDay} and number>0)`;
}
export async function insertOrder(
  db: DrizzleDb,
  { order, lines }: { order: Omit<typeof orders.$inferInsert, "number">; lines: PricedLine[] },
) {
  const { branchId, id, localDay, contactEmail } = order;
  // An unpaid checkout holds a unique placeholder (0, -1, …) until payment gives it the next real number.
  const next =
    order.status === "awaiting_payment"
      ? sql`(select coalesce(min(number),1)-1 from orders where branch_id=${branchId} and local_day=${localDay} and number<1)`
      : nextNumber({ branchId, localDay });
  // Both counts run inside the write transaction. A fourth open order violates NOT NULL and rolls back its lines.
  // Unpaid checkouts don't count: staff never see them, and the IP and email limiters already bound how many start.
  const number = sql<number>`(case when
 (select count(*) from orders where branch_id=${branchId} and contact_email=${contactEmail} and status in ('received','accepted','ready')) < 3
 then ${next} end)`;
  const [result] = await db.batch([
    db
      .insert(orders)
      .values({ ...order, number })
      .returning(),
    ...lines.map((line, position) => db.insert(orderLines).values({ ...line, orderId: id, position })),
  ]);
  return result[0];
}

export async function withLines(db: DrizzleDb, rows: Order[]) {
  const lines: (typeof orderLines.$inferSelect)[] = [];
  for (let i = 0; i < rows.length; i += 90) {
    const ids = rows.slice(i, i + 90).map((row) => row.id);
    lines.push(
      ...(await db.select().from(orderLines).where(inArray(orderLines.orderId, ids)).orderBy(asc(orderLines.position))),
    );
  }
  const groups = Map.groupBy(lines, (line) => line.orderId);
  return rows.map(
    ({
      tokenHash: _hash,
      stripeAccountId: _account,
      stripeCheckoutSessionId: _session,
      stripePaymentIntentId: _intent,
      ...row
    }) => ({ ...row, lines: groups.get(row.id) ?? [] }),
  );
}
