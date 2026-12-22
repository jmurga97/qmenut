import { sql } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/** Physical NFC/QR stands. Each one always opens qmenut.app/s/<code>; only assigned stands have a row. */
export const stands = sqliteTable("stands", {
  code: integer("code").primaryKey(),
  label: text("label").notNull(),
  url: text("url").notNull(),
  // Both restart when the destination changes, so they describe the current restaurant only.
  opens: integer("opens").notNull().default(0),
  lastOpenedAt: integer("last_opened_at"),
  assignedAt: integer("assigned_at")
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
});
