import { z } from "zod";

export const imagePurposeSchema = z.enum(["branchLogo", "branchPhoto", "categoryImage", "dishImage"]);
export const imageContentTypeSchema = z.enum(["image/jpeg", "image/png", "image/webp"]);

export const createImageUploadSchema = z.object({
  branchId: z.string().trim().min(1),
  purpose: imagePurposeSchema,
  filename: z.string().trim().min(1).max(255),
  contentType: imageContentTypeSchema,
  sizeBytes: z
    .number()
    .int()
    .positive()
    .max(25 * 1024 * 1024),
  idempotencyKey: z.string().trim().min(8).max(160),
});

export const getImageUploadSchema = z.object({
  branchId: z.string().trim().min(1),
  purpose: imagePurposeSchema,
  uploadId: z.uuid(),
});

export const imageChangeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("keep") }),
  z.object({ kind: z.literal("remove") }),
  z.object({ kind: z.literal("upload"), uploadId: z.uuid() }),
]);

export const pendingPhotoSchema = z
  .object({
    url: z.url().optional(),
    uploadId: z.uuid().optional(),
    position: z.number().int().min(0),
  })
  .refine(
    (photo) => Boolean(photo.url) !== Boolean(photo.uploadId),
    "Selecciona una imagen o conserva una foto existente",
  );

export type ImagePurpose = z.infer<typeof imagePurposeSchema>;
export type ImageContentType = z.infer<typeof imageContentTypeSchema>;
export type ImageChange = z.infer<typeof imageChangeSchema>;
export type PendingPhotoReference = z.infer<typeof pendingPhotoSchema>;
