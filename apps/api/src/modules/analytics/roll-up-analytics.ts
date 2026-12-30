import { getLocalDayAndMinute } from "@qmenut/db/domain/local-time";
import { analyticsDaily } from "@qmenut/db/schema/analytics";
import { and, eq, sql } from "drizzle-orm";

import { addDays, lastCompleteDay } from "./digest/digest-periods";
import { CONTACT_CHANNELS } from "./restaurant-analytics.types";

import type { RuntimeEnv } from "@/config/env/schema";
import type { DrizzleDb } from "@qmenut/db/client";

/** Yesterday and the two days before it, so one or two missed runs repair themselves. */
const ROLLUP_DAYS = 3;

/** One group of data points as `track` in apps/web/src/lib/analytics.ts sends them. */
interface EventRow extends Record<string, unknown> {
  bucket: number;
  host: string;
  event: string;
  item: string;
  source: string;
  locale: string;
  mode: string;
  total: number;
}

// COUNT(*) is already weighted by Analytics Engine's sampling.
const EVENTS_QUERY = `
  SELECT toUnixTimestamp(toStartOfHour(timestamp)) AS bucket, index1 AS host, blob1 AS event, blob2 AS item,
         blob3 AS source, blob4 AS locale, blob5 AS mode, COUNT(*) AS total
  FROM events.analyticsEngine.qmenut_events
  WHERE timestamp >= $from
  GROUP BY bucket, host, event, item, source, locale, mode
`;

/** Guests' browsers send these values: anything that isn't ours must not reach D1. */
async function knownValues(db: DrizzleDb) {
  const [branches, items, languages] = await Promise.all([
    db.all<{ id: string; host: string; timeZone: string }>(sql`
      SELECT b.id, b.custom_domain AS host, r.timezone AS timeZone
      FROM branches b JOIN restaurants r ON r.id = b.restaurant_id WHERE b.custom_domain IS NOT NULL
    `),
    db.all<{ id: string }>(sql`SELECT id FROM dishes UNION ALL SELECT id FROM promotions`),
    db.all<{ code: string }>(sql`
      SELECT language_code AS code FROM restaurant_languages UNION SELECT default_language_code FROM restaurants
    `),
  ]);
  return {
    branches: new Map(branches.map((branch) => [branch.host, branch])),
    items: new Set<string>(["", ...CONTACT_CHANNELS, ...items.map(({ id }) => id)]),
    languages: new Set(languages.map(({ code }) => code)),
  };
}

interface DailyCounter {
  branch: string;
  day: string;
  metric: string;
  key: string;
  count: number;
}

/** The daily counters a group of events adds to: the event itself plus its breakdowns. */
function countersOf(row: EventRow, known: Awaited<ReturnType<typeof knownValues>>): DailyCounter[] {
  const branch = known.branches.get(row.host);
  const count = Math.round(Number(row.total));
  if (!branch || !known.items.has(row.item) || !Number.isFinite(count) || count <= 0) return [];

  // ponytail: hourly buckets, so zones at :30 or :45 land up to 45 minutes off; bucket by 15 minutes if we sell there.
  const { date, minute } = getLocalDayAndMinute({ nowMs: Number(row.bucket) * 1000, timeZone: branch.timeZone });
  const metrics: [metric: string, key: string][] = [[row.event, row.item]];
  if (row.event === "menu_view") {
    metrics.push(["menu_view.hour", String(Math.floor(minute / 60))]);
    if (known.languages.has(row.locale)) metrics.push(["menu_view.language", row.locale]);
    if (row.source === "qr") metrics.push(["menu_view.qr", ""]);
    if (row.mode === "standalone") metrics.push(["menu_view.standalone", ""]);
  }
  if (row.event === "dish_opened" && (row.source === "featured" || row.source === "highlights")) {
    metrics.push(["dish_opened.featured", ""]);
  }

  return metrics.map(([metric, key]) => ({
    branch: branch.id,
    day: date,
    metric,
    key,
    count,
  }));
}

/**
 * Workers Analytics Engine → `analytics_daily`, by the restaurant's own day. Only a branch's days with events are
 * replaced: running it again is safe, and an empty answer never erases history.
 */
export async function rollUpAnalytics({
  analytics,
  db,
  nowMs,
}: {
  analytics: RuntimeEnv["ANALYTICS_SQL"];
  db: DrizzleDb;
  nowMs: number;
}): Promise<void> {
  if (!analytics) throw new Error("ANALYTICS_SQL is not bound");

  const lastDay = lastCompleteDay(nowMs);
  const firstDay = addDays(lastDay, 1 - ROLLUP_DAYS);
  // A day earlier in UTC: a local day can start up to 14 hours before the UTC one.
  const from = `${addDays(firstDay, -1)}T00:00:00Z`;
  const [{ data }, known] = await Promise.all([
    analytics.query<EventRow>({ query: EVENTS_QUERY, params: { from } }),
    knownValues(db),
  ]);
  const counters = new Map<string, DailyCounter>();

  for (const counter of data.flatMap((row) => countersOf(row, known))) {
    if (counter.day < firstDay || counter.day > lastDay) continue;
    const id = [counter.branch, counter.day, counter.metric, counter.key].join("\0");
    counters.set(id, { ...counter, count: counter.count + (counters.get(id)?.count ?? 0) });
  }

  for (const [branchId, rows] of Map.groupBy(counters.values(), (counter) => counter.branch)) {
    // One JSON parameter instead of chunks: D1 allows 100 bound parameters per query.
    const json = JSON.stringify(rows);
    const replaced = and(
      eq(analyticsDaily.branchId, branchId),
      sql`${analyticsDaily.day} IN (SELECT value ->> 'day' FROM json_each(${json}))`,
    );
    await db.batch([
      db.delete(analyticsDaily).where(replaced),
      db.insert(analyticsDaily).select(sql`
        SELECT value ->> 'branch', value ->> 'day', value ->> 'metric', value ->> 'key', value ->> 'count'
        FROM json_each(${json})
      `),
    ]);
  }
}
