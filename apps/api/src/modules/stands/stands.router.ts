import { stands } from "@qmenut/db/schema/stands";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";

import { labProcedure, publicProcedure, router } from "../../trpc/trpc";

const STAND_COUNT = 50;
const standInput = z.object({ code: z.number().int().min(1).max(STAND_COUNT) });
const assignInput = standInput.extend({
  label: z.string().trim().min(2).max(80),
  url: z
    .url({ protocol: /^https?$/, message: "Usa un enlace completo, p. ej. https://turestaurante.com" })
    .max(500)
    .refine((value) => !/^(?:www\.)?qmenut\.app\/s\//.test(value.replace(/^https?:\/\//i, "").toLowerCase()), {
      message: "Un soporte no puede llevar a otro soporte",
    }),
});

/** Public: resolves a stand and counts the opening in one statement. Null when nobody assigned it yet. */
export const standsRouter = router({
  open: publicProcedure.input(standInput).mutation(async ({ ctx, input }) => {
    const [stand] = await ctx.db
      .update(stands)
      .set({ opens: sql`${stands.opens} + 1`, lastOpenedAt: Date.now() })
      .where(eq(stands.code, input.code))
      .returning({ url: stands.url });
    return stand?.url ?? null;
  }),
});

export const labStandsRouter = router({
  list: labProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db.select().from(stands);
    const assigned = new Map(rows.map((stand) => [stand.code, stand]));
    return Array.from({ length: STAND_COUNT }, (_, index) => ({
      code: index + 1,
      stand: assigned.get(index + 1) ?? null,
    }));
  }),

  assign: labProcedure.input(assignInput).mutation(async ({ ctx, input: { code, label, url } }) => {
    // Fixing the name keeps the count; a new destination starts it again.
    const sameUrl = sql`${stands.url} = excluded.url`;
    await ctx.db
      .insert(stands)
      .values({ code, label, url, assignedAt: Date.now() })
      .onConflictDoUpdate({
        target: stands.code,
        set: {
          label,
          url,
          opens: sql`CASE WHEN ${sameUrl} THEN ${stands.opens} ELSE 0 END`,
          lastOpenedAt: sql`CASE WHEN ${sameUrl} THEN ${stands.lastOpenedAt} END`,
          assignedAt: sql`CASE WHEN ${sameUrl} THEN ${stands.assignedAt} ELSE excluded.assigned_at END`,
        },
      });
  }),

  release: labProcedure.input(standInput).mutation(async ({ ctx, input }) => {
    await ctx.db.delete(stands).where(eq(stands.code, input.code));
  }),
});
