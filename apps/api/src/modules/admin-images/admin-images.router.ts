import { createImageUploadSchema, getImageUploadSchema } from "./image-input.schema";
import { getImageUploadStatus, reserveImageUpload } from "./image-store";
import { requireFeature } from "../../lib/billing/entitlement";
import { router, tenantProcedure } from "../../trpc/trpc";
import { assertBranchAccess } from "../admin-tenant/assert-branch-access";
import { requirePermission } from "../admin-tenant/require-permission";

import type { ImagePurpose } from "./image-input.schema";
import type { TenantContext } from "../../trpc/trpc";

function requireImagePermission(tenant: TenantContext, purpose: ImagePurpose): void {
  requirePermission(tenant, purpose === "branchLogo" || purpose === "branchPhoto" ? "branch.write" : "menu.write");
}

export const adminImagesRouter = router({
  createUpload: tenantProcedure.input(createImageUploadSchema).mutation(async ({ ctx, input }) => {
    requireImagePermission(ctx.tenant, input.purpose);
    await assertBranchAccess({
      db: ctx.db,
      restaurantId: ctx.tenant.restaurantId,
      branchId: input.branchId,
    });

    if (input.purpose === "categoryImage" || input.purpose === "dishImage") {
      await requireFeature(ctx, { feature: "menu.images", branchId: input.branchId });
    }

    return reserveImageUpload({
      db: ctx.db,
      env: ctx.env,
      restaurantId: ctx.tenant.restaurantId,
      branchId: input.branchId,
      purpose: input.purpose,
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
      idempotencyKey: input.idempotencyKey,
    });
  }),
  getUpload: tenantProcedure.input(getImageUploadSchema).query(async ({ ctx, input }) => {
    requireImagePermission(ctx.tenant, input.purpose);
    await assertBranchAccess({
      db: ctx.db,
      restaurantId: ctx.tenant.restaurantId,
      branchId: input.branchId,
    });

    return getImageUploadStatus({
      db: ctx.db,
      restaurantId: ctx.tenant.restaurantId,
      branchId: input.branchId,
      purpose: input.purpose,
      uploadId: input.uploadId,
    });
  }),
});
