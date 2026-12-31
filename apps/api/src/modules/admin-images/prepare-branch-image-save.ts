import { resolveUploadedImageUrls } from "./image-store";
import { validateImageReference, validateImageReferences } from "./validate-image-reference";

import type { ImageChange, PendingPhotoReference } from "./image-input.schema";
import type { RuntimeEnv } from "../../config/env/schema";
import type { DrizzleDb } from "@qmenut/db/client";

async function resolveBranchLogoChange(input: {
  branchId: string;
  change: ImageChange;
  db: DrizzleDb;
  env: RuntimeEnv;
  existingLogo: string | null;
  restaurantId: string;
}): Promise<{ logoUrl: string | null; preserveLogo: boolean }> {
  switch (input.change.kind) {
    case "keep":
      return { logoUrl: input.existingLogo, preserveLogo: true };
    case "remove":
      return { logoUrl: null, preserveLogo: false };
    case "upload": {
      const resolved = await resolveUploadedImageUrls({
        db: input.db,
        env: input.env,
        restaurantId: input.restaurantId,
        branchId: input.branchId,
        purpose: "branchLogo",
        uploadIds: [input.change.uploadId],
      });
      return { logoUrl: resolved.get(input.change.uploadId) ?? null, preserveLogo: false };
    }
  }
}

async function resolveBranchGalleryChange(input: {
  branchId: string;
  db: DrizzleDb;
  env: RuntimeEnv;
  existingPhotos: { url: string; position: number }[];
  gallery: PendingPhotoReference[] | undefined;
  restaurantId: string;
}): Promise<{ photos: { url: string; position: number }[]; preservePhotos: boolean }> {
  if (!input.gallery) return { photos: [], preservePhotos: true };

  const existingRefs = input.gallery.flatMap((photo) => (photo.url ? [{ imageUrl: photo.url }] : []));
  await validateImageReferences({
    db: input.db,
    env: input.env,
    restaurantId: input.restaurantId,
    branchId: input.branchId,
    purpose: "branchPhoto",
    existingUrls: input.existingPhotos.map((photo) => photo.url),
    images: existingRefs,
  });

  const uploadIds = input.gallery.flatMap((photo) => (photo.uploadId ? [photo.uploadId] : []));
  const resolved = await resolveUploadedImageUrls({
    db: input.db,
    env: input.env,
    restaurantId: input.restaurantId,
    branchId: input.branchId,
    purpose: "branchPhoto",
    uploadIds,
  });

  const photos = input.gallery.flatMap((photo) => {
    const url = photo.uploadId ? resolved.get(photo.uploadId) : photo.url;
    return url ? [{ url, position: photo.position }] : [];
  });
  return { photos, preservePhotos: false };
}

export async function prepareBranchImageSave(input: {
  db: DrizzleDb;
  env: RuntimeEnv;
  restaurantId: string;
  branchId: string;
  existingLogo: string | null;
  existingPhotos: { url: string; position: number }[];
  logoUrl: string | null;
  logoUploadId?: string;
  photos: { url: string; position: number; uploadId?: string }[];
  changes?: { logo: ImageChange; gallery?: PendingPhotoReference[] };
}) {
  if (!input.changes) {
    await validateImageReference({
      db: input.db,
      env: input.env,
      restaurantId: input.restaurantId,
      branchId: input.branchId,
      purpose: "branchLogo",
      existingUrl: input.existingLogo,
      imageUrl: input.logoUrl,
      uploadId: input.logoUploadId,
    });
    await validateImageReferences({
      db: input.db,
      env: input.env,
      restaurantId: input.restaurantId,
      branchId: input.branchId,
      purpose: "branchPhoto",
      existingUrls: input.existingPhotos.map((photo) => photo.url),
      images: input.photos.map((photo) => ({ imageUrl: photo.url, uploadId: photo.uploadId })),
    });
    return {
      logoUrl: input.logoUrl,
      photos: input.photos.map(({ position, url }) => ({ position, url })),
      preserveLogo: false,
      preservePhotos: false,
    };
  }

  const [logo, gallery] = await Promise.all([
    resolveBranchLogoChange({
      db: input.db,
      env: input.env,
      restaurantId: input.restaurantId,
      branchId: input.branchId,
      existingLogo: input.existingLogo,
      change: input.changes.logo,
    }),
    resolveBranchGalleryChange({
      db: input.db,
      env: input.env,
      restaurantId: input.restaurantId,
      branchId: input.branchId,
      existingPhotos: input.existingPhotos,
      gallery: input.changes.gallery,
    }),
  ]);

  return {
    logoUrl: logo.logoUrl,
    preserveLogo: logo.preserveLogo,
    photos: gallery.photos,
    preservePhotos: gallery.preservePhotos,
  };
}
