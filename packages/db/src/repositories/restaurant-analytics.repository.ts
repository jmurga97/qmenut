import { sql } from "drizzle-orm";

import type { DrizzleDb } from "../client";

/**
 * Lecturas para `getRestaurantAnalyticsSnapshot`: la actividad anónima sale de `analytics_daily`; pedidos,
 * fidelización y premios se calculan sobre sus tablas transaccionales, que son la fuente autoritativa.
 */

export interface RestaurantAnalyticsPeriodInput {
  db: DrizzleDb;
  fromDay: string;
  restaurantId: string;
  toDay: string;
}

function toNumber(value: unknown): number {
  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : 0;
}

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null;
  }

  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : null;
}

export interface ActivityRow {
  branchId: string;
  branchName: string;
  metric: string;
  key: string;
  /** Dish or promotion name; null when it is not one of this restaurant's. */
  label: string | null;
  count: number;
}

/** Every anonymous metric of the period in one read; the snapshot picks and adds up what it shows. */
export function listActivity({
  db,
  fromDay,
  restaurantId,
  toDay,
}: RestaurantAnalyticsPeriodInput): Promise<ActivityRow[]> {
  return db.all<ActivityRow>(sql`
    SELECT a.branch_id AS branchId, b.name AS branchName, a.metric, a.key,
           COALESCE(d.name, p.name) AS label, SUM(a.count) AS count
    FROM analytics_daily a
    JOIN branches b ON b.id = a.branch_id
    LEFT JOIN dishes d ON a.metric = 'dish_opened' AND d.id = a.key AND d.restaurant_id = b.restaurant_id
    LEFT JOIN promotions p ON a.metric = 'promo_opened' AND p.id = a.key AND p.restaurant_id = b.restaurant_id
    WHERE b.restaurant_id = ${restaurantId} AND a.day BETWEEN ${fromDay} AND ${toDay}
    GROUP BY a.branch_id, a.metric, a.key
  `);
}

export interface PickupPeriodRows {
  /** Orders the restaurant received, by outcome and payment option. */
  groups: { status: string; paymentOption: string; orders: number; total: number }[];
  /** Orders per UTC hour (epoch hours); the caller moves them to the restaurant's clock. */
  hours: { hour: number; orders: number }[];
  topDishes: { id: string; name: string; quantity: number }[];
  medianMinutesToAccept: number | null;
  buyers: number;
  returningBuyers: number;
}

/** Null when no branch has ordering access. Unpaid checkouts never reached the restaurant, so they don't count. */
export async function getPickupRows(input: RestaurantAnalyticsPeriodInput): Promise<PickupPeriodRows | null> {
  const { db, fromDay, restaurantId, toDay } = input;
  const access = await db.all(
    sql`SELECT 1 FROM branch_ordering_settings WHERE restaurant_id = ${restaurantId} AND access_granted = 1 LIMIT 1`,
  );
  if (access.length === 0) return null;

  const received = sql`o.restaurant_id = ${restaurantId} AND o.fulfillment = 'pickup'
    AND o.status <> 'awaiting_payment' AND o.local_day BETWEEN ${fromDay} AND ${toDay}`;
  const [groups, hours, topDishes, [accept], [buyers]] = await Promise.all([
    db.all<PickupPeriodRows["groups"][number]>(sql`
      SELECT o.status, o.payment_option AS paymentOption, COUNT(*) AS orders, SUM(o.total) AS total
      FROM orders o WHERE ${received} GROUP BY o.status, o.payment_option
    `),
    db.all<PickupPeriodRows["hours"][number]>(sql`
      SELECT o.created_at / 3600000 AS hour, COUNT(*) AS orders FROM orders o WHERE ${received} GROUP BY 1
    `),
    db.all<PickupPeriodRows["topDishes"][number]>(sql`
      SELECT COALESCE(l.dish_id, l.name) AS id, MAX(l.name) AS name, SUM(l.quantity) AS quantity
      FROM orders o JOIN order_lines l ON l.order_id = o.id
      WHERE ${received} GROUP BY 1 ORDER BY quantity DESC, name LIMIT 5
    `),
    // An order expires ten minutes after the restaurant receives it, which for online payments is later than created_at.
    db.all<{ minutes: number | null }>(sql`
      WITH waits AS (
        SELECT (o.accepted_at - o.expires_at) / 60000.0 + 10 AS minutes FROM orders o
        WHERE ${received} AND o.accepted_at IS NOT NULL AND o.expires_at IS NOT NULL
      ), ranked AS (
        SELECT minutes, ROW_NUMBER() OVER (ORDER BY minutes) AS rn, COUNT(*) OVER () AS total FROM waits
      )
      SELECT AVG(minutes) AS minutes FROM ranked WHERE rn IN ((total + 1) / 2, (total + 2) / 2)
    `),
    db.all<{ buyers: number; returning: number | null }>(sql`
      SELECT COUNT(*) AS buyers, SUM(EXISTS (
        SELECT 1 FROM orders e
        WHERE e.restaurant_id = ${restaurantId} AND e.contact_email = guests.contact_email
          AND e.status <> 'awaiting_payment' AND e.local_day < ${fromDay}
      )) AS "returning"
      FROM (SELECT DISTINCT o.contact_email FROM orders o WHERE ${received}) guests
    `),
  ]);

  return {
    groups,
    hours,
    topDishes,
    medianMinutesToAccept: toNullableNumber(accept?.minutes),
    buyers: toNumber(buyers?.buyers),
    returningBuyers: toNumber(buyers?.returning),
  };
}

export interface LoyaltyPeriodMetrics {
  stampVisits: number;
  visitors: number;
  repeaters: number;
  /** Mediana de días entre visitas consecutivas dentro del periodo; null sin pares suficientes. */
  medianDaysBetweenVisits: number | null;
  /** Visitas con visita prevista anterior; denominador de recurrence30d excluye primeras visitas absolutas. */
  visitsWithPrevious: number;
  /** De las anteriores, cuántas se repitieron en ≤ 30 días. */
  returnsWithin30Days: number;
}

interface LoyaltyPeriodInput {
  db: DrizzleDb;
  fromMs: number;
  restaurantId: string;
  toMs: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export async function getLoyaltyVisitors(input: LoyaltyPeriodInput): Promise<LoyaltyPeriodMetrics> {
  const { db, fromMs, restaurantId, toMs } = input;
  const [visitorsRow] = await db.all<{ repeaters: number; visitors: number; stamp_visits: number }>(sql`
    SELECT COUNT(*) AS visitors, SUM(n) AS stamp_visits, SUM(CASE WHEN n >= 2 THEN 1 ELSE 0 END) AS repeaters
    FROM (
      SELECT customer_id, COUNT(*) AS n
      FROM customer_visits
      WHERE restaurant_id = ${restaurantId} AND created_at BETWEEN ${fromMs} AND ${toMs}
      GROUP BY customer_id
    )
  `);
  const [medianRow] = await db.all<{ median_gap_days: number | null }>(sql`
    WITH ordered AS (
      SELECT customer_id, created_at,
             LAG(created_at) OVER (PARTITION BY customer_id ORDER BY created_at) AS previous_at
      FROM customer_visits
      WHERE restaurant_id = ${restaurantId} AND created_at BETWEEN ${fromMs} AND ${toMs}
    ), gaps AS (
      SELECT (created_at - previous_at) * 1.0 / ${DAY_MS} AS gap_days
      FROM ordered
      WHERE previous_at IS NOT NULL
    ), ranked AS (
      SELECT gap_days, ROW_NUMBER() OVER (ORDER BY gap_days) AS rn, COUNT(*) OVER () AS total
      FROM gaps
    )
    SELECT AVG(gap_days) AS median_gap_days FROM ranked WHERE rn IN ((total + 1) / 2, (total + 2) / 2)
  `);
  const [recurrenceRow] = await db.all<{ within_30: number; with_previous: number }>(sql`
    WITH history AS (
      SELECT customer_id, created_at,
             LAG(created_at) OVER (PARTITION BY customer_id ORDER BY created_at) AS previous_at
      FROM customer_visits
      WHERE restaurant_id = ${restaurantId} AND created_at <= ${toMs}
    )
    SELECT
      SUM(CASE WHEN previous_at IS NOT NULL THEN 1 ELSE 0 END) AS with_previous,
      SUM(CASE WHEN previous_at IS NOT NULL AND (created_at - previous_at) <= ${30 * DAY_MS} THEN 1 ELSE 0 END) AS within_30
    FROM history
    WHERE created_at >= ${fromMs}
  `);

  return {
    stampVisits: toNumber(visitorsRow?.stamp_visits),
    visitors: toNumber(visitorsRow?.visitors),
    repeaters: toNumber(visitorsRow?.repeaters),
    medianDaysBetweenVisits: toNullableNumber(medianRow?.median_gap_days),
    visitsWithPrevious: toNumber(recurrenceRow?.with_previous),
    returnsWithin30Days: toNumber(recurrenceRow?.within_30),
  };
}

export interface CardsSummary {
  total: number;
  /** Con al menos una visita en los últimos 30 días respecto al fin del periodo. */
  activeLast30Days: number;
  stampsBalanceTotal: number;
}

interface CardsSummaryInput {
  activeCutoffMs: number;
  activeUntilMs: number;
  db: DrizzleDb;
  restaurantId: string;
}

export async function getCardsSummary({
  activeCutoffMs,
  activeUntilMs,
  db,
  restaurantId,
}: CardsSummaryInput): Promise<CardsSummary> {
  const [row] = await db.all<{ active_last_30: number; stamps_total: number; total: number }>(sql`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN EXISTS (SELECT 1 FROM customer_visits v WHERE v.customer_id = customer_restaurants.customer_id AND v.restaurant_id = customer_restaurants.restaurant_id AND v.created_at BETWEEN ${activeCutoffMs} AND ${activeUntilMs}) THEN 1 ELSE 0 END) AS active_last_30,
      SUM(stamps_balance) AS stamps_total
    FROM customer_restaurants
    WHERE restaurant_id = ${restaurantId}
  `);

  return {
    total: toNumber(row?.total),
    activeLast30Days: toNumber(row?.active_last_30),
    stampsBalanceTotal: toNumber(row?.stamps_total),
  };
}

export interface RewardsStatusCounts {
  expired: number;
  pending: number;
  rejected: number;
  requested: number;
  validated: number;
}

export interface RewardReturnRow {
  cost: number;
  dishPrice: number | null;
  percentage: number | null;
  specialPrice: number | null;
  type: "free_dish" | "percentage_discount" | "special_price";
  validatedAt: number;
}

export async function getRedemptionStatusCounts(input: LoyaltyPeriodInput): Promise<RewardsStatusCounts> {
  const { db, fromMs, restaurantId, toMs } = input;
  const [row] = await db.all<{
    expired: number;
    pending: number;
    rejected: number;
    requested: number;
    validated: number;
  }>(sql`
    SELECT
      COUNT(*) AS requested,
      SUM(CASE WHEN status = 'expired' THEN 1 ELSE 0 END) AS expired,
      SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
      SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejected,
      (
        SELECT COUNT(*)
        FROM loyalty_redemptions validated
        WHERE validated.restaurant_id = ${restaurantId}
          AND validated.status = 'validated'
          AND validated.validated_at BETWEEN ${fromMs} AND ${toMs}
      ) AS validated
    FROM loyalty_redemptions requested
    WHERE requested.restaurant_id = ${restaurantId} AND requested.created_at BETWEEN ${fromMs} AND ${toMs}
  `);

  return {
    expired: toNumber(row?.expired),
    pending: toNumber(row?.pending),
    rejected: toNumber(row?.rejected),
    requested: toNumber(row?.requested),
    validated: toNumber(row?.validated),
  };
}

/** Filas para el coste estimado de premios validados en el periodo (misma fórmula que loyalty insights). */
export async function listValidatedRedemptionsInPeriod(input: LoyaltyPeriodInput): Promise<RewardReturnRow[]> {
  const { db, fromMs, restaurantId, toMs } = input;
  const rows = await db.all<{
    cost: number;
    dish_price: number | null;
    percentage: number | null;
    special_price: number | null;
    type: RewardReturnRow["type"];
    validated_at: number;
  }>(sql`
    SELECT r.cost, r.validated_at, rw.type, rw.percentage, rw.special_price, d.price AS dish_price
    FROM loyalty_redemptions r
    JOIN loyalty_rewards rw ON rw.id = r.reward_id
    LEFT JOIN dishes d ON d.id = rw.free_dish_id
    WHERE r.restaurant_id = ${restaurantId} AND r.status = 'validated' AND r.validated_at BETWEEN ${fromMs} AND ${toMs}
  `);

  return rows.map((row) => ({
    validatedAt: Number(row.validated_at),
    cost: toNumber(row.cost),
    type: row.type,
    percentage: toNullableNumber(row.percentage),
    specialPrice: toNullableNumber(row.special_price),
    dishPrice: toNullableNumber(row.dish_price),
  }));
}

/** Mediana de horas desde el alta de la tarjeta hasta la validación del primer premio. */
export async function getMedianHoursToFirstReward(
  input: Omit<LoyaltyPeriodInput, "fromMs"> & { fromMs: number },
): Promise<number | null> {
  const { db, fromMs, restaurantId, toMs } = input;
  const [row] = await db.all<{ median_hours: number | null }>(sql`
    WITH first_rewards AS (
      SELECT r.customer_id, MIN(r.validated_at) AS first_validated_at
      FROM loyalty_redemptions r
      WHERE r.restaurant_id = ${restaurantId} AND r.status = 'validated' AND r.validated_at IS NOT NULL
      GROUP BY r.customer_id
      HAVING MIN(r.validated_at) BETWEEN ${fromMs} AND ${toMs}
    ), elapsed AS (
      SELECT (fr.first_validated_at - cr.created_at) * 1.0 / 3600000 AS hours
      FROM first_rewards fr
      JOIN customer_restaurants cr ON cr.customer_id = fr.customer_id AND cr.restaurant_id = ${restaurantId}
      WHERE cr.created_at IS NOT NULL
    ), ranked AS (
      SELECT hours, ROW_NUMBER() OVER (ORDER BY hours) AS rn, COUNT(*) OVER () AS total
      FROM elapsed
      WHERE hours >= 0
    )
    SELECT AVG(hours) AS median_hours FROM ranked WHERE rn IN ((total + 1) / 2, (total + 2) / 2)
  `);

  return toNullableNumber(row?.median_hours);
}
