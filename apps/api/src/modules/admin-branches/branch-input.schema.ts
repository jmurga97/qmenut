import { z } from "zod";

import { imageChangeSchema, pendingPhotoSchema } from "../admin-images/image-input.schema";

const nullableText = z
  .string()
  .trim()
  .max(2000)
  .optional()
  .transform((value) => (value && value.length > 0 ? value : null));

const nullableEmail = nullableText.refine(
  (value) => value === null || z.email().safeParse(value).success,
  "Email no válido",
);

const nullableMediaUrl = nullableText.refine(
  (value) =>
    value === null ||
    (z.url().safeParse(value).success &&
      (value.startsWith("https://") || value.startsWith("http://localhost:") || value.startsWith("http://127.0.0.1:"))),
  "La URL debe empezar por https://",
);

const minuteSchema = z.number().int().min(0).max(1439);
const latitudeSchema = z.number().min(-90).max(90).nullable();
const longitudeSchema = z.number().min(-180).max(180).nullable();
const supportedTimeZones = new Set([...Intl.supportedValuesOf("timeZone"), "UTC"]);

const branchInfoSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    address: nullableText,
    latitude: latitudeSchema,
    longitude: longitudeSchema,
    phone: nullableText,
    whatsapp: nullableText,
    socialLinksJson: nullableText,
    logoUrl: nullableMediaUrl,
    logoUploadId: z.uuid().optional(),
  })
  .superRefine((value, context) => {
    if ((value.latitude === null) === (value.longitude === null)) return;

    context.addIssue({
      code: "custom",
      message: "La latitud y la longitud deben informarse juntas",
      path: [value.latitude === null ? "latitude" : "longitude"],
    });
  });

// Un cierre anterior a la apertura cruza la medianoche (18:00 → 00:00), como las ventanas de promociones.
export const scheduleRowSchema = z.object({
  dayOfWeek: z.number().int().min(1).max(7),
  openMinute: minuteSchema,
  closeMinute: minuteSchema,
});

export const photoRowSchema = z.object({
  url: z.url().trim(),
  position: z.number().int().min(0),
  uploadId: z.uuid().optional(),
});

export const saveBranchSettingsSchema = z.object({
  operationId: z.uuid().optional(),
  imageChanges: z
    .object({ logo: imageChangeSchema, gallery: z.array(pendingPhotoSchema).max(20).optional() })
    .optional(),
  branchId: z.string().trim().min(1),
  timezone: z
    .string()
    .trim()
    .refine((value) => supportedTimeZones.has(value), "Zona horaria no válida"),
  info: branchInfoSchema,
  legal: z.object({
    dataProtectionEmail: nullableEmail,
    legalAddress: nullableText,
    legalName: nullableText,
    taxId: nullableText,
  }),
  schedules: z.array(scheduleRowSchema).max(21).default([]),
  photos: z.array(photoRowSchema).max(20).default([]),
});
