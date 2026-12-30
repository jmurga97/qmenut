import { sql } from "drizzle-orm";
import { check, index, integer, primaryKey, sqliteTable, text, unique } from "drizzle-orm/sqlite-core";

import { users } from "./auth";
import { branches } from "./branches";
import { restaurants } from "./restaurants";

const epochMilliseconds = sql`(unixepoch() * 1000)`;

/**
 * Anonymous menu activity per branch and local day, rolled up from Workers Analytics Engine (which keeps three months).
 * `metric` is an event name, or `event.facet` for a breakdown of it; `key` is the dish, promotion, channel, language or hour.
 */
export const analyticsDaily = sqliteTable(
  "analytics_daily",
  {
    branchId: text("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "cascade" }),
    day: text("day").notNull(),
    metric: text("metric").notNull(),
    key: text("key").notNull().default(""),
    count: integer("count").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.branchId, table.day, table.metric, table.key] }),
    check("analytics_daily_count", sql`${table.count} >= 0`),
  ],
);

/** Calendario del digest quincenal: fila única con el ancla del último periodo cerrado. */
export const digestSchedule = sqliteTable(
  "digest_schedule",
  {
    id: integer("id").primaryKey(),
    anchorEndDay: text("anchor_end_day"),
    updatedAt: integer("updated_at").notNull().default(epochMilliseconds),
  },
  (table) => [check("digest_schedule_singleton", sql`${table.id} = 1`)],
);

/**
 * Entregas del digest por destinatario. La clave única restaurante–usuario–periodo evita
 * duplicados entre ejecuciones; nunca se guardan direcciones de correo ni cuerpos.
 */
export const digestDeliveries = sqliteTable(
  "digest_deliveries",
  {
    id: text("id").primaryKey(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    periodStartDay: text("period_start_day").notNull(),
    periodEndDay: text("period_end_day").notNull(),
    status: text("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    lastErrorCode: text("last_error_code"),
    leaseExpiresAt: integer("lease_expires_at"),
    sentAt: integer("sent_at"),
    createdAt: integer("created_at").notNull().default(epochMilliseconds),
    updatedAt: integer("updated_at").notNull().default(epochMilliseconds),
  },
  (table) => [
    unique("ux_digest_deliveries_recipient_period").on(table.restaurantId, table.userId, table.periodEndDay),
    index("idx_digest_deliveries_status").on(table.status, table.leaseExpiresAt),
    check("digest_deliveries_status", sql`${table.status} IN ('pending', 'sending', 'sent', 'failed')`),
    check("digest_deliveries_attempts", sql`${table.attempts} >= 0`),
  ],
);
