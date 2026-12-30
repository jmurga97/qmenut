/** Modelo del snapshot que comparten la página de analítica del admin y el resumen quincenal. */

export interface RankedItem {
  id: string;
  name: string | null;
  count: number;
}

export interface DishEngagement extends RankedItem {
  /** Aperturas del plato divididas por cargas de carta del periodo. */
  openRatePerLoad: number;
}

export const CONTACT_CHANNELS = ["map", "phone", "social", "whatsapp"] as const;

export interface MenuEngagement {
  topDishes: DishEngagement[];
  dishOpensTotal: number;
  /** Aperturas totales divididas por cargas; puede superar 100 % si se abren varios platos. */
  opensPerLoad: number;
  featuredOpens: number;
  sectionOpens: number;
  categoriesReached: number;
  promotionOpensTotal: number;
  topPromotions: RankedItem[];
}

export interface ContactPwaUsage {
  contactActions: Record<(typeof CONTACT_CHANNELS)[number], number>;
  contactActionsTotal: number;
  pwaInstalls: number;
}

export interface LoyaltyView {
  cardsTotal: number;
  cardsActiveLast30Days: number;
  cardsInactive: number;
  visits: number;
  stampVisits: number;
  repeatVisitRate: number | null;
  medianDaysBetweenVisits: number | null;
  recurrence30dRate: number | null;
}

export interface RewardsView {
  requested: number;
  validated: number;
  rejected: number;
  expired: number;
  pending: number;
  /** Horas desde el alta de tarjeta hasta el primer premio validado (mediana). */
  medianHoursToFirstReward: number | null;
  /** Coste estimado de premios validados en el periodo, en céntimos; null sin ticket medio. */
  estimatedRewardCostCents: number | null;
  stampsBalanceTotal: number;
}

export interface PickupView {
  orders: number;
  /** Suma de los pedidos entregados, en unidades menores. */
  sales: number;
  salesByPayment: RankedItem[];
  averageTicket: number | null;
  ordersPerLoad: number | null;
  medianMinutesToAccept: number | null;
  outcomes: Record<"collected" | "notCollected" | "cancelled" | "rejected" | "expired", number>;
  buyers: number;
  /** Compradores del periodo que ya habían pedido antes. */
  returningBuyers: number;
  topDishes: RankedItem[];
  peakHours: RankedItem[];
  /** Embudo anónimo: visitas que llegaron a cada paso. El último paso, los pedidos, es `orders`. */
  funnel: { added: number; openedCart: number; submitted: number };
}

export interface RestaurantAnalyticsPeriod {
  loads: number;
  qrLoadShare: number;
  standaloneShare: number;
  languages: RankedItem[];
  branches: RankedItem[];
  peakHours: RankedItem[];
  menu: MenuEngagement;
  contactPwa: ContactPwaUsage;
  loyalty: LoyaltyView;
  rewards: RewardsView;
  /** Null si ninguna sucursal tiene pedidos activados. */
  pickup: PickupView | null;
}

export type MetricTrend =
  | { kind: "count"; current: number; previous: number; changeRatio: number | null }
  | { kind: "rate"; current: number | null; previous: number | null; changePoints: number | null };

export interface AnalyticsComparison {
  metrics: Record<string, MetricTrend>;
}

export interface AnalyticsInsight {
  code: string;
  tone: "improvement" | "opportunity";
  messageEs: string;
}

export interface RestaurantAnalyticsSnapshot {
  restaurantId: string;
  period: { fromDay: string; toDay: string };
  comparisonPeriod: { fromDay: string; toDay: string } | null;
  current: RestaurantAnalyticsPeriod;
  previous: RestaurantAnalyticsPeriod | null;
  comparison: AnalyticsComparison | null;
  insights: AnalyticsInsight[];
  insufficientData: boolean;
}
