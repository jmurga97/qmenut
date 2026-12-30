import { DrizzleQueryError } from "drizzle-orm";

/** Logs a handled error for Workers Logs and Issues. Pass the Error itself: Cloudflare can't source-map a `stack` string. */
export function captureException(error: unknown, tags: Record<string, string>): void {
  if (error instanceof DrizzleQueryError) {
    // Its message and stack list the query values (guest emails, phones), so log the D1 error and the SQL instead.
    console.error(error.cause ?? "Query failed", { ...tags, query: error.query });
    return;
  }

  console.error(error, tags);
}
