import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { branches } from "./branches";
import { dishes } from "./menu";

import type { ReportedKind, ReportedMethods } from "../domain/ordering";
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";

const branchColumns = () => ({ restaurantId: text("restaurant_id").notNull(), branchId: text("branch_id").notNull() });
const branchKey = (t: { branchId: AnySQLiteColumn; restaurantId: AnySQLiteColumn }) =>
  foreignKey({ columns: [t.branchId, t.restaurantId], foreignColumns: [branches.id, branches.restaurantId] }).onDelete(
    "cascade",
  );
const flag = (name: string) => integer(name, { mode: "boolean" }).notNull().default(false);
export const branchOrderingSettings = sqliteTable(
  "branch_ordering_settings",
  {
    ...branchColumns(),
    accessGranted: flag("access_granted"),
    grantedAt: integer("granted_at"),
    isEnabled: flag("is_enabled"),
    payOnline: flag("pay_online"),
    payInPerson: integer("pay_in_person", { mode: "boolean" }).notNull().default(true),
    // Null: the branch takes no reported payments.
    reportedMethods: text("reported_methods", { mode: "json" }).$type<ReportedMethods>(),
    prepMinutes: integer("prep_minutes").notNull().default(20),
    pausedAt: integer("paused_at"),
    pausedBy: text("paused_by", { enum: ["staff", "auto"] }),
    consecutiveExpired: integer("consecutive_expired").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.branchId] }),
    branchKey(t),
    check("ordering_payment", sql`${t.payOnline} or ${t.payInPerson} or ${t.reportedMethods} is not null`),
    check("ordering_prep", sql`${t.prepMinutes} between 5 and 120`),
    check("ordering_pause", sql`${t.pausedBy} in ('staff','auto')`),
  ],
);

export const orderStatuses = [
  "awaiting_payment",
  "received",
  "accepted",
  "ready",
  "collected",
  "not_collected",
  "cancelled",
  "expired",
  "rejected",
] as const;
export const orders = sqliteTable(
  "orders",
  {
    id: text("id").primaryKey(),
    ...branchColumns(),
    number: integer("number").notNull(),
    localDay: text("local_day").notNull(),
    fulfillment: text("fulfillment", { enum: ["pickup", "delivery"] }).notNull(),
    status: text("status", { enum: orderStatuses }).notNull(),
    paymentOption: text("payment_option", { enum: ["online", "in_person", "reported"] }).notNull(),
    paidAt: integer("paid_at"),
    // Reported only: the method the guest paid with and the reference staff look for in their bank or wallet.
    paymentMethod: text("payment_method").$type<ReportedKind>(),
    paymentReference: text("payment_reference"),
    contactName: text("contact_name").notNull(),
    contactPhone: text("contact_phone").notNull(),
    contactEmail: text("contact_email").notNull(),
    note: text("note"),
    pickupAt: integer("pickup_at").notNull(),
    isAsap: flag("is_asap"),
    currency: text("currency").notNull(),
    total: integer("total").notNull(),
    vesRate: text("ves_rate"),
    locale: text("locale").notNull(),
    tokenHash: text("token_hash").notNull(),
    stripeAccountId: text("stripe_account_id"),
    stripeCheckoutSessionId: text("stripe_checkout_session_id"),
    stripePaymentIntentId: text("stripe_payment_intent_id"),
    refundedAt: integer("refunded_at"),
    expiresAt: integer("expires_at"),
    acceptedAt: integer("accepted_at"),
    readyAt: integer("ready_at"),
    closedAt: integer("closed_at"),
    cancelledBy: text("cancelled_by", { enum: ["staff", "guest"] }),
    // Persist the winning action across Stripe retries before publishing its new state.
    pendingAction: text("pending_action", { enum: ["accept", "reject", "expire", "guestCancel", "cancel"] }),
    pendingPickupAt: integer("pending_pickup_at"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    branchKey(t),
    uniqueIndex("order_number").on(t.branchId, t.localDay, t.number),
    uniqueIndex("order_token").on(t.tokenHash),
    index("orders_branch").on(t.branchId, t.status, t.createdAt),
    index("orders_email").on(t.restaurantId, t.contactEmail),
    index("orders_expiry").on(t.status, t.expiresAt),
    check(
      "order_status",
      sql`${t.status} in ('awaiting_payment','received','accepted','ready','collected','not_collected','cancelled','expired','rejected')`,
    ),
    check("order_payment", sql`${t.paymentOption} in ('online','in_person','reported')`),
    check("order_fulfillment", sql`${t.fulfillment} in ('pickup','delivery')`),
    check("order_cancel", sql`${t.cancelledBy} in ('staff','guest')`),
  ],
);
export const orderLines = sqliteTable(
  "order_lines",
  {
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    dishId: text("dish_id").references(() => dishes.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    choices: text("choices_json", { mode: "json" })
      .$type<{ group: string; option: string; priceDelta: number }[]>()
      .notNull(),
    quantity: integer("quantity").notNull(),
    unitPrice: integer("unit_price").notNull(),
    lineTotal: integer("line_total").notNull(),
  },
  (t) => [primaryKey({ columns: [t.orderId, t.position] })],
);
