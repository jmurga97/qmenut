import { TRPCError } from "@trpc/server";

import { resolveUploadedImageUrls } from "./image-store";

import type { ImagePurpose } from "./image-input.schema";
import type { RuntimeEnv } from "../../config/env/schema";
import type { DrizzleDb } from "@qmenut/db/client";

interface ValidateImageReferenceInput {
  branchId: string;
  db: DrizzleDb;
  env: RuntimeEnv;
  existingUrl: string | null;
  imageUrl: string | null;
  purpose: ImagePurpose;
  restaurantId: string;
  uploadId?: string;
}

export async function validateImageReference(input: ValidateImageReferenceInput): Promise<void> {
  if (input.imageUrl === input.existingUrl || input.imageUrl === null) return;

  if (!input.uploadId) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Las imágenes nuevas deben subirse desde el administrador de qmenut",
    });
  }

  const resolved = await resolveUploadedImageUrls({
    db: input.db,
    env: input.env,
    restaurantId: input.restaurantId,
    branchId: input.branchId,
    purpose: input.purpose,
    uploadIds: [input.uploadId],
  });
  if (resolved.get(input.uploadId) !== input.imageUrl) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "La imagen no coincide con la subida",
    });
  }
}

interface ImageReferenceRow {
  imageUrl: string;
  uploadId?: string;
}

interface ValidateImageReferencesInput {
  branchId: string;
  db: DrizzleDb;
  env: RuntimeEnv;
  existingUrls: string[];
  images: ImageReferenceRow[];
  purpose: ImagePurpose;
  restaurantId: string;
}

export async function validateImageReferences(input: ValidateImageReferencesInput): Promise<void> {
  const availableExistingUrls = new Map<string, number>();
  for (const url of input.existingUrls) {
    availableExistingUrls.set(url, (availableExistingUrls.get(url) ?? 0) + 1);
  }

  const changed = input.images.filter((image) => {
    const available = availableExistingUrls.get(image.imageUrl) ?? 0;
    if (available === 0) return true;
    availableExistingUrls.set(image.imageUrl, available - 1);
    return false;
  });

  if (changed.length === 0) return;

  const uploadIds: string[] = [];
  for (const image of changed) {
    if (!image.uploadId) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Las imágenes nuevas deben subirse desde el administrador de qmenut",
      });
    }
    uploadIds.push(image.uploadId);
  }

  const resolved = await resolveUploadedImageUrls({
    db: input.db,
    env: input.env,
    restaurantId: input.restaurantId,
    branchId: input.branchId,
    purpose: input.purpose,
    uploadIds,
  });

  for (const image of changed) {
    if (!image.uploadId || resolved.get(image.uploadId) !== image.imageUrl) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "La imagen no coincide con la subida",
      });
    }
  }
}
