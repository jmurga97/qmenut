import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { branches } from "./branches";
import { dishes } from "./menu";
import { restaurants } from "./restaurants";

export const clubWindows = ["day", "month"] as const;
export type ClubWindow = (typeof clubWindows)[number];

const restaurantId = () =>
  text("restaurant_id")
    .notNull()
    .references(() => restaurants.id, { onDelete: "cascade" });

export const clubPlans = sqliteTable(
  "club_plans",
  {
    id: text("id").primaryKey(),
    restaurantId: restaurantId(),
    name: text("name").notNull(),
    description: text("description"),
    itemLabel: text("item_label").notNull(),
    dishId: text("dish_id").references(() => dishes.id, { onDelete: "set null" }),
    quantity: integer("quantity").notNull(),
    window: text("window", { enum: clubWindows }).notNull(),
    // Cents per month. Checkout prices each new member from it; members keep the price they joined at.
    priceAmount: integer("price_amount").notNull(),
    currency: text("currency").notNull(),
    stripeProductId: text("stripe_product_id"),
    archivedAt: integer("archived_at"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    index("club_plans_restaurant").on(t.restaurantId),
    check("club_plan_quantity", sql`${t.quantity} between 1 and 10`),
    check("club_plan_window", sql`${t.window} in ('day','month')`),
    check("club_plan_price", sql`${t.priceAmount} >= 50`),
  ],
);

export const clubMemberships = sqliteTable(
  "club_memberships",
  {
    id: text("id").primaryKey(),
    restaurantId: restaurantId(),
    planId: text("plan_id")
      .notNull()
      .references(() => clubPlans.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    stripeSubscriptionId: text("stripe_subscription_id").notNull().unique(),
    // Mirrors Stripe's subscription status; only 'active' redeems.
    status: text("status").notNull(),
    cancelAtPeriodEnd: integer("cancel_at_period_end", { mode: "boolean" }).notNull().default(false),
    currentPeriodStart: integer("current_period_start").notNull(),
    currentPeriodEnd: integer("current_period_end").notNull(),
    // Bumped on every emailed pass link: older links and devices stop working.
    tokenVersion: integer("token_version").notNull().default(1),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [index("club_memberships_email").on(t.restaurantId, t.email)],
);

export const clubRedemptions = sqliteTable(
  "club_redemptions",
  {
    id: text("id").primaryKey(),
    membershipId: text("membership_id")
      .notNull()
      .references(() => clubMemberships.id, { onDelete: "cascade" }),
    restaurantId: restaurantId(),
    branchId: text("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "cascade" }),
    // The restaurant's calendar day, for `day` windows.
    localDay: text("local_day").notNull(),
    createdAt: integer("created_at").notNull(),
    undoneAt: integer("undone_at"),
    undoneBy: text("undone_by"),
  },
  (t) => [
    index("club_redemptions_membership").on(t.membershipId, t.createdAt),
    index("club_redemptions_branch").on(t.branchId, t.localDay),
  ],
);
