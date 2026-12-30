import { getLocalDayAndMinute } from "@qmenut/db/domain/local-time";
import { getLoyaltyProgram } from "@qmenut/db/repositories/loyalty-admin.repository";
import {
  getCardsSummary,
  getLoyaltyVisitors,
  getMedianHoursToFirstReward,
  getPickupRows,
  getRedemptionStatusCounts,
  listActivity,
  listValidatedRedemptionsInPeriod,
} from "@qmenut/db/repositories/restaurant-analytics.repository";
import { restaurants } from "@qmenut/db/schema/restaurants";
import { eq } from "drizzle-orm";

import type {
  AnalyticsComparison,
  LoyaltyView,
  MetricTrend,
  PickupView,
  RankedItem,
  RestaurantAnalyticsPeriod,
  RestaurantAnalyticsSnapshot,
  RewardsView,
} from "./restaurant-analytics.types";
import type { DrizzleDb } from "@qmenut/db/client";
import type { ActivityRow, RewardReturnRow } from "@qmenut/db/repositories/restaurant-analytics.repository";

/**
 * Servicio interno de snapshots de analítica por restaurante. Agrupa el comportamiento
 * anónimo de la carta, los pedidos y la fidelización, compara el
 * periodo con el periodo anterior y deriva insights deterministas. El endpoint autenticado
 * del admin reutiliza exactamente esta función.
 */

const TOP_DISHES_LIMIT = 10;
const TOP_PROMOTIONS_LIMIT = 5;
const PEAK_HOURS_LIMIT = 3;

interface PeriodBounds {
  fromDay: string;
  toDay: string;
}

function ratio(part: number, total: number): number | null {
  return total > 0 ? part / total : null;
}

function rewardCostFor(row: RewardReturnRow, ticketMedio: number): number {
  switch (row.type) {
    case "free_dish":
      return row.dishPrice ?? 0;
    case "special_price":
      return row.dishPrice !== null && row.specialPrice !== null ? row.dishPrice - row.specialPrice : 0;
    case "percentage_discount":
      return row.percentage === null ? 0 : Math.round((row.percentage / 100) * ticketMedio);
  }
}

/** Misma fórmula que admin-loyalty insights (coste estimado del premio validado). */
function sumRewardCost(rows: RewardReturnRow[], ticketMedio: number): number {
  let total = 0;

  for (const row of rows) {
    total += rewardCostFor(row, ticketMedio);
  }

  return total;
}

async function buildLoyaltyRewards({
  bounds,
  db,
  restaurantId,
}: {
  bounds: PeriodBounds;
  db: DrizzleDb;
  restaurantId: string;
}): Promise<{ loyalty: LoyaltyView; rewards: RewardsView }> {
  const fromMs = Date.parse(`${bounds.fromDay}T00:00:00Z`);
  const toMs = Date.parse(`${bounds.toDay}T23:59:59.999Z`);
  const loyaltyInput = { db, fromMs, restaurantId, toMs };

  const [visitors, cards] = await Promise.all([
    getLoyaltyVisitors(loyaltyInput),
    getCardsSummary({ activeCutoffMs: toMs - 30 * 24 * 60 * 60 * 1000 + 1, activeUntilMs: toMs, db, restaurantId }),
  ]);
  const [statuses, validatedRedemptions] = await Promise.all([
    getRedemptionStatusCounts(loyaltyInput),
    listValidatedRedemptionsInPeriod(loyaltyInput),
  ]);
  const [medianHoursToFirstReward, program] = await Promise.all([
    getMedianHoursToFirstReward(loyaltyInput),
    getLoyaltyProgram({ db, restaurantId }),
  ]);
  const ticketMedio = program?.ticketMedio ?? null;
  const estimatedRewardCostCents = ticketMedio === null ? null : sumRewardCost(validatedRedemptions, ticketMedio);

  return {
    loyalty: {
      cardsTotal: cards.total,
      cardsActiveLast30Days: cards.activeLast30Days,
      cardsInactive: Math.max(cards.total - cards.activeLast30Days, 0),
      visits: visitors.visitors,
      stampVisits: visitors.stampVisits,
      repeatVisitRate: ratio(visitors.repeaters, visitors.visitors),
      medianDaysBetweenVisits: visitors.medianDaysBetweenVisits,
      recurrence30dRate: ratio(visitors.returnsWithin30Days, visitors.visitsWithPrevious),
    },
    rewards: {
      requested: statuses.requested,
      validated: statuses.validated,
      rejected: statuses.rejected,
      expired: statuses.expired,
      pending: statuses.pending,
      medianHoursToFirstReward,
      estimatedRewardCostCents,
      stampsBalanceTotal: cards.stampsBalanceTotal,
    },
  };
}

/** Adds up rows by id, biggest first. */
function rank<T>(rows: T[], toItem: (row: T) => RankedItem): RankedItem[] {
  const items = new Map<string, RankedItem>();

  for (const row of rows) {
    const item = toItem(row);
    items.set(item.id, { ...item, count: item.count + (items.get(item.id)?.count ?? 0) });
  }

  return [...items.values()].toSorted((a, b) => b.count - a.count);
}

const byKey = (row: ActivityRow): RankedItem => ({ id: row.key, name: row.label, count: row.count });

interface PeriodInput {
  bounds: PeriodBounds;
  db: DrizzleDb;
  restaurantId: string;
  timeZone: string;
}

async function buildPickup({
  bounds,
  db,
  restaurantId,
  timeZone,
  total,
}: PeriodInput & { total: (metric: string) => number }): Promise<PickupView | null> {
  const rows = await getPickupRows({ db, fromDay: bounds.fromDay, restaurantId, toDay: bounds.toDay });
  if (!rows) return null;

  const { groups, hours, ...rest } = rows;
  const count = (status: string) =>
    groups.filter((group) => group.status === status).reduce((sum, group) => sum + group.orders, 0);
  const salesByPayment = rank(
    groups.filter((group) => group.status === "collected"),
    (group) => ({ id: group.paymentOption, name: null, count: group.total }),
  );
  const orders = groups.reduce((sum, group) => sum + group.orders, 0);
  const sales = salesByPayment.reduce((sum, payment) => sum + payment.count, 0);

  return {
    ...rest,
    orders,
    sales,
    salesByPayment,
    averageTicket: ratio(sales, count("collected")),
    ordersPerLoad: ratio(orders, total("menu_view")),
    outcomes: {
      collected: count("collected"),
      notCollected: count("not_collected"),
      cancelled: count("cancelled"),
      rejected: count("rejected"),
      expired: count("expired"),
    },
    topDishes: rest.topDishes.map(({ id, name, quantity }) => ({ id, name, count: quantity })),
    peakHours: rank(hours, (row) => {
      const { minute } = getLocalDayAndMinute({ nowMs: row.hour * 3_600_000, timeZone });
      return { id: String(Math.floor(minute / 60)), name: null, count: row.orders };
    }).slice(0, PEAK_HOURS_LIMIT),
    funnel: {
      added: total("cart_item_added"),
      openedCart: total("cart_opened"),
      submitted: total("checkout_started"),
    },
  };
}

async function buildPeriodView(input: PeriodInput): Promise<RestaurantAnalyticsPeriod> {
  const { bounds, db, restaurantId } = input;
  const activity = await listActivity({ db, fromDay: bounds.fromDay, restaurantId, toDay: bounds.toDay });
  const of = (metric: string) => activity.filter((row) => row.metric === metric);
  const total = (metric: string) => of(metric).reduce((sum, row) => sum + row.count, 0);

  const [{ loyalty, rewards }, pickup] = await Promise.all([
    buildLoyaltyRewards({ bounds, db, restaurantId }),
    buildPickup({ ...input, total }),
  ]);
  const loads = total("menu_view");
  const dishOpensTotal = total("dish_opened");
  const featuredOpens = total("dish_opened.featured");
  const channels = new Map(rank(of("contact_action_tapped"), byKey).map((channel) => [channel.id, channel.count]));

  return {
    loads,
    qrLoadShare: ratio(total("menu_view.qr"), loads) ?? 0,
    standaloneShare: ratio(total("menu_view.standalone"), loads) ?? 0,
    languages: rank(of("menu_view.language"), byKey),
    branches: rank(of("menu_view"), (row) => ({ id: row.branchId, name: row.branchName, count: row.count })),
    peakHours: rank(of("menu_view.hour"), byKey).slice(0, PEAK_HOURS_LIMIT),
    menu: {
      topDishes: rank(of("dish_opened"), byKey)
        .filter((dish) => dish.name !== null)
        .slice(0, TOP_DISHES_LIMIT)
        .map((dish) => ({ ...dish, openRatePerLoad: ratio(dish.count, loads) ?? 0 })),
      dishOpensTotal,
      opensPerLoad: ratio(dishOpensTotal, loads) ?? 0,
      featuredOpens,
      sectionOpens: dishOpensTotal - featuredOpens,
      categoriesReached: total("menu_category_reached"),
      promotionOpensTotal: total("promo_opened"),
      topPromotions: rank(of("promo_opened"), byKey).slice(0, TOP_PROMOTIONS_LIMIT),
    },
    contactPwa: {
      contactActions: {
        map: channels.get("map") ?? 0,
        phone: channels.get("phone") ?? 0,
        social: channels.get("social") ?? 0,
        whatsapp: channels.get("whatsapp") ?? 0,
      },
      contactActionsTotal: total("contact_action_tapped"),
      pwaInstalls: total("pwa_installed"),
    },
    loyalty,
    rewards,
    pickup,
  };
}

function countTrend(current: number, previous: number): MetricTrend {
  return {
    kind: "count",
    current,
    previous,
    changeRatio: previous > 0 ? (current - previous) / previous : null,
  };
}

function rateTrend(current: number | null, previous: number | null): MetricTrend {
  return {
    kind: "rate",
    current,
    previous,
    changePoints: current !== null && previous !== null ? current - previous : null,
  };
}

function buildComparison(current: RestaurantAnalyticsPeriod, previous: RestaurantAnalyticsPeriod): AnalyticsComparison {
  return {
    metrics: {
      loads: countTrend(current.loads, previous.loads),
      qr_load_share: rateTrend(current.qrLoadShare, previous.qrLoadShare),
      standalone_share: rateTrend(current.standaloneShare, previous.standaloneShare),
      dish_opens_per_load: rateTrend(current.menu.opensPerLoad, previous.menu.opensPerLoad),
      featured_opens: countTrend(current.menu.featuredOpens, previous.menu.featuredOpens),
      promotion_opens: countTrend(current.menu.promotionOpensTotal, previous.menu.promotionOpensTotal),
      contact_actions: countTrend(current.contactPwa.contactActionsTotal, previous.contactPwa.contactActionsTotal),
      pwa_installs: countTrend(current.contactPwa.pwaInstalls, previous.contactPwa.pwaInstalls),
      loyalty_visits: countTrend(current.loyalty.stampVisits, previous.loyalty.stampVisits),
      repeat_visit_rate: rateTrend(current.loyalty.repeatVisitRate, previous.loyalty.repeatVisitRate),
      recurrence_30d_rate: rateTrend(current.loyalty.recurrence30dRate, previous.loyalty.recurrence30dRate),
      rewards_validated: countTrend(current.rewards.validated, previous.rewards.validated),
      pickup_orders: countTrend(current.pickup?.orders ?? 0, previous.pickup?.orders ?? 0),
      pickup_sales: countTrend(current.pickup?.sales ?? 0, previous.pickup?.sales ?? 0),
    },
  };
}

export interface GetRestaurantAnalyticsSnapshotInput {
  db: DrizzleDb;
  /** Día local (YYYY-MM-DD) inicial del periodo, incluido. */
  from: string;
  /** Día local final del periodo, incluido. */
  to: string;
  /** Inicio del periodo de comparación; por defecto los 15 días anteriores. */
  comparisonFrom?: string;
  comparisonTo?: string;
  restaurantId: string;
}

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function shiftDays(day: string, amount: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + amount * 86_400_000).toISOString().slice(0, 10);
}

/** Umbral mínimo de cargas en ambos periodos para permitir conclusiones comparativas. */
export const MIN_LOADS_FOR_INSIGHTS = 20;

export async function getRestaurantAnalyticsSnapshot({
  comparisonFrom,
  comparisonTo,
  db,
  from,
  restaurantId,
  to,
}: GetRestaurantAnalyticsSnapshotInput): Promise<RestaurantAnalyticsSnapshot> {
  if (!DAY_PATTERN.test(from) || !DAY_PATTERN.test(to) || from > to) {
    throw new Error("Rango de periodo inválido");
  }

  const resolvedComparison: PeriodBounds | null =
    comparisonFrom && comparisonTo
      ? { fromDay: comparisonFrom, toDay: comparisonTo }
      : { fromDay: shiftDays(from, -15), toDay: shiftDays(from, -1) };

  if (!DAY_PATTERN.test(resolvedComparison.fromDay) || !DAY_PATTERN.test(resolvedComparison.toDay)) {
    throw new Error("Rango de comparación inválido");
  }

  const restaurant = await db
    .select({ timeZone: restaurants.timezone })
    .from(restaurants)
    .where(eq(restaurants.id, restaurantId))
    .get();
  const input = { db, restaurantId, timeZone: restaurant?.timeZone ?? "Europe/Madrid" };
  const current = await buildPeriodView({ ...input, bounds: { fromDay: from, toDay: to } });
  const previous = await buildPeriodView({ ...input, bounds: resolvedComparison });

  const insufficientData = current.loads < MIN_LOADS_FOR_INSIGHTS || previous.loads < MIN_LOADS_FOR_INSIGHTS;
  const comparison = buildComparison(current, previous);

  const { deriveAnalyticsInsights } = await import("./derive-analytics-insights");
  const insights = insufficientData ? [] : deriveAnalyticsInsights({ comparison, current, previous });

  return {
    restaurantId,
    period: { fromDay: from, toDay: to },
    comparisonPeriod: resolvedComparison,
    current,
    previous,
    comparison,
    insights,
    insufficientData,
  };
}
