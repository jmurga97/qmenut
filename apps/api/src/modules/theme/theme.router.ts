import { qmTenantThemeEditableSchema } from "@qmenut/ui/theme/tenant-theme-config";
import { z } from "zod";
import { partial } from "zod/mini";

import { requireFeature } from "../../lib/billing/entitlement";
import { bumpPublicContentVersion, getTheme, putTheme } from "../../lib/theme/tenant-theme-store";
import { router, tenantProcedure } from "../../trpc/trpc";
import { requirePermission } from "../admin-tenant/require-permission";
import { resolveBranchHost } from "../admin-tenant/resolve-branch-host";

const branchIdSchema = z.object({ branchId: z.string().trim().min(1) });

const saveThemeSchema = branchIdSchema.extend({
  config: partial(qmTenantThemeEditableSchema, { showMenuPhotos: true, showDishPhoto: true }),
});

export const themeRouter = router({
  get: tenantProcedure.input(branchIdSchema).query(async ({ ctx, input }) => {
    const host = await resolveBranchHost({
      db: ctx.db,
      restaurantId: ctx.tenant.restaurantId,
      branchId: input.branchId,
    });
    return getTheme(ctx.env, host);
  }),
  save: tenantProcedure.input(saveThemeSchema).mutation(async ({ ctx, input }) => {
    requirePermission(ctx.tenant, "theme.write");
    await requireFeature(ctx, { feature: "theme", branchId: input.branchId });
    const host = await resolveBranchHost({
      db: ctx.db,
      restaurantId: ctx.tenant.restaurantId,
      branchId: input.branchId,
    });
    await putTheme({ config: input.config, env: ctx.env, host });
    // Best-effort invalidation: the theme is already persisted, so a failed bump must not
    // surface as a failed save.
    try {
      await bumpPublicContentVersion(ctx.env, host);
    } catch (error) {
      console.error(`No se pudo actualizar la versión del contenido público para ${host}`, error);
    }
    return { host };
  }),
});
