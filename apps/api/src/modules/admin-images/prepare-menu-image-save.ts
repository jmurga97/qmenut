import { resolveUploadedImageUrls } from "./image-store";
import { validateImageReference } from "./validate-image-reference";
import { requireFeature } from "../../lib/billing/entitlement";

import type { ImageChange, ImagePurpose } from "./image-input.schema";
import type { RuntimeEnv } from "../../config/env/schema";
import type { DrizzleDb } from "@qmenut/db/client";

export async function prepareMenuImageSave(input: {
  branchId: string;
  data: { imageChange?: ImageChange; imageUploadId?: string; imageUrl: string | null };
  db: DrizzleDb;
  env: RuntimeEnv;
  existingUrl: string | null;
  purpose: ImagePurpose;
  restaurantId: string;
}) {
  const change = input.data.imageChange;
  const addsImage = change
    ? change.kind === "upload"
    : input.data.imageUrl !== null && input.data.imageUrl !== input.existingUrl;
  if (addsImage) {
    await requireFeature(
      { db: input.db, tenant: { restaurantId: input.restaurantId } },
      { feature: "menu.images", branchId: input.branchId },
    );
  }

  if (!change) {
    await validateImageReference({
      db: input.db,
      env: input.env,
      restaurantId: input.restaurantId,
      branchId: input.branchId,
      purpose: input.purpose,
      existingUrl: input.existingUrl,
      imageUrl: input.data.imageUrl,
      uploadId: input.data.imageUploadId,
    });
    return { imageUrl: input.data.imageUrl, preserveImage: false };
  }

  switch (change.kind) {
    case "keep":
      return { imageUrl: input.existingUrl, preserveImage: true };
    case "remove":
      return { imageUrl: null, preserveImage: false };
    case "upload": {
      const resolved = await resolveUploadedImageUrls({
        db: input.db,
        env: input.env,
        restaurantId: input.restaurantId,
        branchId: input.branchId,
        purpose: input.purpose,
        uploadIds: [change.uploadId],
      });
      return { imageUrl: resolved.get(change.uploadId) ?? null, preserveImage: false };
    }
  }
}
