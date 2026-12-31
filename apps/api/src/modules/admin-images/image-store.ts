import { imageUploads } from "@qmenut/db/schema/images";
import { TRPCError } from "@trpc/server";
import { and, eq, inArray } from "drizzle-orm";

import { buildPublicMediaUrl, buildUploadEndpointUrl, buildUploadObjectKey } from "./media-url";

import type { ImageContentType, ImagePurpose } from "./image-input.schema";
import type { RuntimeEnv } from "../../config/env/schema";
import type { DrizzleDb } from "@qmenut/db/client";

type UploadRow = typeof imageUploads.$inferSelect;

interface ReserveUploadInput {
  branchId: string;
  contentType: ImageContentType;
  db: DrizzleDb;
  env: RuntimeEnv;
  idempotencyKey: string;
  purpose: ImagePurpose;
  restaurantId: string;
  sizeBytes: number;
}

export interface ReservedUploadResponse {
  publicUrl: string;
  status: "awaiting_upload" | "succeeded";
  upload: {
    headers: { "Content-Type": string };
    url: string;
  } | null;
  uploadId: string;
}

function formatReservedUpload(row: UploadRow, env: RuntimeEnv): ReservedUploadResponse {
  if (!row.publicUrl || !row.contentType) {
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Registro de subida incompleto" });
  }
  if (row.uploadedAt !== null) {
    return { uploadId: row.uploadId, status: "succeeded", publicUrl: row.publicUrl, upload: null };
  }
  return {
    uploadId: row.uploadId,
    status: "awaiting_upload",
    publicUrl: row.publicUrl,
    upload: {
      url: buildUploadEndpointUrl({ apiBaseUrl: env.BETTER_AUTH_URL, uploadId: row.uploadId }),
      headers: { "Content-Type": row.contentType },
    },
  };
}

function assertIdempotencyMatches(existing: UploadRow, input: ReserveUploadInput): void {
  if (
    existing.branchId !== input.branchId ||
    existing.purpose !== input.purpose ||
    existing.contentType !== input.contentType ||
    existing.sizeBytes !== input.sizeBytes
  ) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "La clave de subida ya se utilizó con otro archivo o destino",
    });
  }
}

export async function reserveImageUpload(input: ReserveUploadInput): Promise<ReservedUploadResponse> {
  const findExisting = () =>
    input.db
      .select()
      .from(imageUploads)
      .where(
        and(eq(imageUploads.restaurantId, input.restaurantId), eq(imageUploads.idempotencyKey, input.idempotencyKey)),
      )
      .get();

  const existing = await findExisting();
  if (existing) {
    assertIdempotencyMatches(existing, input);
    return formatReservedUpload(existing, input.env);
  }

  const uploadId = crypto.randomUUID();
  const objectKey = buildUploadObjectKey({
    branchId: input.branchId,
    contentType: input.contentType,
    purpose: input.purpose,
    restaurantId: input.restaurantId,
    uploadId,
  });
  const publicUrl = buildPublicMediaUrl({ mediaPublicUrl: input.env.MEDIA_PUBLIC_URL, objectKey });

  await input.db
    .insert(imageUploads)
    .values({
      uploadId,
      restaurantId: input.restaurantId,
      branchId: input.branchId,
      purpose: input.purpose,
      idempotencyKey: input.idempotencyKey,
      objectKey,
      publicUrl,
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
      uploadedAt: null,
      createdAt: Date.now(),
    })
    .onConflictDoNothing();

  const stored = await findExisting();
  if (!stored) {
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "No se pudo registrar la subida" });
  }
  assertIdempotencyMatches(stored, input);
  return formatReservedUpload(stored, input.env);
}

export async function getImageUploadStatus(input: {
  branchId: string;
  db: DrizzleDb;
  purpose: ImagePurpose;
  restaurantId: string;
  uploadId: string;
}) {
  const row = await input.db
    .select()
    .from(imageUploads)
    .where(
      and(
        eq(imageUploads.uploadId, input.uploadId),
        eq(imageUploads.restaurantId, input.restaurantId),
        eq(imageUploads.branchId, input.branchId),
        eq(imageUploads.purpose, input.purpose),
      ),
    )
    .get();

  if (!row) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Subida de imagen no encontrada" });
  }

  return {
    uploadId: row.uploadId,
    status: row.uploadedAt === null ? ("awaiting_upload" as const) : ("succeeded" as const),
    imageUrl: row.uploadedAt === null ? null : row.publicUrl,
  };
}

export async function resolveUploadedImageUrls(input: {
  branchId: string;
  db: DrizzleDb;
  env: RuntimeEnv;
  purpose: ImagePurpose;
  restaurantId: string;
  uploadIds: string[];
}): Promise<Map<string, string>> {
  const uniqueIds = [...new Set(input.uploadIds)];
  if (uniqueIds.length === 0) return new Map();

  const rows = await input.db
    .select()
    .from(imageUploads)
    .where(
      and(
        inArray(imageUploads.uploadId, uniqueIds),
        eq(imageUploads.restaurantId, input.restaurantId),
        eq(imageUploads.branchId, input.branchId),
        eq(imageUploads.purpose, input.purpose),
      ),
    );

  if (rows.length !== uniqueIds.length) {
    throw new TRPCError({ code: "FORBIDDEN", message: "La subida no pertenece a esta sucursal o propósito" });
  }

  const urls = new Map<string, string>();
  for (const row of rows) {
    if (row.uploadedAt === null || !row.objectKey || !row.publicUrl) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "La imagen no ha terminado de subirse" });
    }
    const stored = await input.env.MEDIA_BUCKET.head(row.objectKey);
    if (!stored) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "La imagen no se encuentra en almacenamiento" });
    }
    urls.set(row.uploadId, row.publicUrl);
  }
  return urls;
}
