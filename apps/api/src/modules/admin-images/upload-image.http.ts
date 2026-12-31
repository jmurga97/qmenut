import { resolveActiveMembership } from "@qmenut/db/repositories/restaurant-users.repository";
import { imageUploads } from "@qmenut/db/schema/images";
import { canMember, isInternalSupportEmail } from "@qmenut/permissions";
import { and, eq } from "drizzle-orm";

import { imageContentTypeSchema } from "./image-input.schema";
import { matchesImageMagicBytes, MAX_IMAGE_BYTES } from "./media-url";
import { createAuth } from "../../auth/create-auth";
import { jsonResponse } from "../../http/json";
import { hasPlanFeature } from "../../lib/billing/entitlement";

import type { RuntimeEnv } from "../../config/env/schema";
import type { DrizzleDb } from "@qmenut/db/client";

const CACHE_CONTROL_IMMUTABLE = "public, max-age=31536000, immutable";

function errorResponse(message: string, status: number): Response {
  return jsonResponse({ error: message }, { status });
}

type ResolvedUploadTenant =
  | { error: Response }
  | { error?: undefined; tenant: { email: string; restaurantId: string; roleCode: "owner" | "admin" | "staff" } };

async function resolveUploadTenant({
  db,
  env,
  request,
}: {
  db: DrizzleDb;
  env: RuntimeEnv;
  request: Request;
}): Promise<ResolvedUploadTenant> {
  const auth = createAuth({ db, env });
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return { error: errorResponse("No autorizado", 401) };

  const membership = await resolveActiveMembership({
    activeRestaurantId: session.session.activeRestaurantId ?? null,
    db,
    userId: session.user.id,
  });
  if (!membership) return { error: errorResponse("Sin membresía activa", 403) };

  if (
    membership.roleCode !== "owner" &&
    !isInternalSupportEmail(session.user.email) &&
    !(await hasPlanFeature({ db, tenant: membership }, { feature: "users" }))
  ) {
    return { error: errorResponse("El restaurante está en el plan Básico", 403) };
  }

  return {
    tenant: { email: session.user.email, restaurantId: membership.restaurantId, roleCode: membership.roleCode },
  };
}

export async function handleImageUpload({
  db,
  env,
  request,
  uploadId,
}: {
  db: DrizzleDb;
  env: RuntimeEnv;
  request: Request;
  uploadId: string;
}): Promise<Response> {
  const resolved = await resolveUploadTenant({ db, env, request });
  if (resolved.error) return resolved.error;
  const { tenant } = resolved;

  const row = await db
    .select()
    .from(imageUploads)
    .where(and(eq(imageUploads.uploadId, uploadId), eq(imageUploads.restaurantId, tenant.restaurantId)))
    .get();
  if (!row || !row.objectKey || !row.publicUrl || !row.contentType) {
    return errorResponse("Subida no encontrada", 404);
  }

  const permission = row.purpose === "branchLogo" || row.purpose === "branchPhoto" ? "branch.write" : "menu.write";
  if (!canMember({ email: tenant.email, roleCode: tenant.roleCode }, permission)) {
    return errorResponse("Sin permisos para subir esta imagen", 403);
  }

  if (row.uploadedAt !== null) {
    return jsonResponse({ uploadId: row.uploadId, url: row.publicUrl });
  }

  const parsedContentType = imageContentTypeSchema.safeParse(row.contentType);
  const requestType = request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (!parsedContentType.success || requestType !== parsedContentType.data) {
    return errorResponse("Tipo de contenido no coincide con la subida reservada", 415);
  }

  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_IMAGE_BYTES) {
    return errorResponse("La imagen supera el límite de 25 MiB", 413);
  }

  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength === 0) return errorResponse("El archivo está vacío", 400);
  if (bytes.byteLength > MAX_IMAGE_BYTES) return errorResponse("La imagen supera el límite de 25 MiB", 413);

  if (!matchesImageMagicBytes({ bytes, contentType: parsedContentType.data })) {
    return errorResponse("El archivo no es una imagen JPEG, PNG o WebP válida", 415);
  }

  await env.MEDIA_BUCKET.put(row.objectKey, bytes, {
    httpMetadata: {
      contentType: parsedContentType.data,
      cacheControl: CACHE_CONTROL_IMMUTABLE,
    },
  });

  await db
    .update(imageUploads)
    .set({ sizeBytes: bytes.byteLength, uploadedAt: Date.now() })
    .where(and(eq(imageUploads.uploadId, row.uploadId), eq(imageUploads.restaurantId, tenant.restaurantId)));

  return jsonResponse({ uploadId: row.uploadId, url: row.publicUrl });
}
