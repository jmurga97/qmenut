import { listBranchPhotos, updateGoogleReviewsConnection } from "@qmenut/db/repositories/admin-branches.repository";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { saveBranchSettingsSchema } from "./branch-input.schema";
import { getBranchSettings } from "./get-branch-settings";
import { autocompleteAddresses, getPlaceLocation } from "./google-places-autocomplete.service";
import { searchGooglePlaces } from "./google-places.service";
import { saveBranchSettings } from "./save-branch-settings";
import { requireFeature } from "../../lib/billing/entitlement";
import {
  bumpPublicContentVersionForBranch,
  bumpPublicContentVersionForRestaurant,
} from "../../lib/public-content-version";
import { router, tenantProcedure } from "../../trpc/trpc";
import { imageSaveOperation } from "../admin-images/image-save-operation";
import { prepareBranchImageSave } from "../admin-images/prepare-branch-image-save";
import { assertBranchAccess } from "../admin-tenant/assert-branch-access";
import { requirePermission } from "../admin-tenant/require-permission";

const branchIdSchema = z.object({ branchId: z.string().trim().min(1) });
const searchAddressesSchema = branchIdSchema.extend({ query: z.string().trim().min(3).max(200) });
const autocompleteAddressesSchema = searchAddressesSchema.extend({ sessionToken: z.uuid() });
const resolveAddressSchema = branchIdSchema.extend({
  placeId: z.string().trim().min(1).max(500),
  sessionToken: z.uuid(),
});
const googleReviewsConnectionSchema = branchIdSchema
  .extend({
    enabled: z.boolean(),
    placeId: z.string().trim().min(1).max(500).nullable(),
  })
  .refine((value) => !value.enabled || value.placeId !== null, {
    message: "Conecta una ficha de Google antes de activar las reseñas",
    path: ["enabled"],
  });

export const adminBranchesRouter = router({
  get: tenantProcedure
    .input(branchIdSchema)
    .query(({ ctx, input }) =>
      getBranchSettings({ db: ctx.db, restaurantId: ctx.tenant.restaurantId, branchId: input.branchId }),
    ),
  searchAddresses: tenantProcedure.input(autocompleteAddressesSchema).query(async ({ ctx, input }) => {
    requirePermission(ctx.tenant, "branch.write");
    const branch = await assertBranchAccess({
      db: ctx.db,
      restaurantId: ctx.tenant.restaurantId,
      branchId: input.branchId,
    });

    const throttle = await ctx.env.GEOCODING_LIMITER.limit({ key: ctx.tenant.membershipId });
    if (!throttle.success) {
      throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Demasiadas búsquedas, espera un momento" });
    }

    if (!ctx.env.GOOGLE_PLACES_API_KEY) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "El autocompletado de direcciones no está configurado",
      });
    }

    try {
      return await autocompleteAddresses({
        apiKey: ctx.env.GOOGLE_PLACES_API_KEY,
        latitude: branch.latitude,
        longitude: branch.longitude,
        query: input.query,
        sessionToken: input.sessionToken,
      });
    } catch (error) {
      console.error("No se pudieron obtener sugerencias de direcciones", error);
      throw new TRPCError({
        cause: error,
        code: "BAD_GATEWAY",
        message: "No se pudieron buscar direcciones en este momento",
      });
    }
  }),
  getAddressLocation: tenantProcedure.input(resolveAddressSchema).query(async ({ ctx, input }) => {
    requirePermission(ctx.tenant, "branch.write");
    await assertBranchAccess({
      db: ctx.db,
      restaurantId: ctx.tenant.restaurantId,
      branchId: input.branchId,
    });

    const throttle = await ctx.env.GEOCODING_LIMITER.limit({ key: ctx.tenant.membershipId });
    if (!throttle.success) {
      throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Demasiadas búsquedas, espera un momento" });
    }

    if (!ctx.env.GOOGLE_PLACES_API_KEY) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "El autocompletado de direcciones no está configurado",
      });
    }

    try {
      return await getPlaceLocation({
        apiKey: ctx.env.GOOGLE_PLACES_API_KEY,
        placeId: input.placeId,
        sessionToken: input.sessionToken,
      });
    } catch (error) {
      console.error("No se pudo obtener la ubicación de la dirección", error);
      throw new TRPCError({
        cause: error,
        code: "BAD_GATEWAY",
        message: "No se pudo obtener la ubicación de la dirección",
      });
    }
  }),
  searchGooglePlaces: tenantProcedure.input(searchAddressesSchema).query(async ({ ctx, input }) => {
    requirePermission(ctx.tenant, "branch.write");
    const branch = await assertBranchAccess({
      db: ctx.db,
      restaurantId: ctx.tenant.restaurantId,
      branchId: input.branchId,
    });
    const throttle = await ctx.env.GEOCODING_LIMITER.limit({ key: ctx.tenant.membershipId });
    if (!throttle.success) {
      throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Demasiadas búsquedas, espera un momento" });
    }
    if (!ctx.env.GOOGLE_PLACES_API_KEY) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "La búsqueda de fichas de Google no está configurada",
      });
    }

    try {
      return await searchGooglePlaces({
        apiKey: ctx.env.GOOGLE_PLACES_API_KEY,
        latitude: branch.latitude,
        longitude: branch.longitude,
        query: input.query,
      });
    } catch (error) {
      console.error("No se pudieron buscar fichas de Google", error);
      throw new TRPCError({
        cause: error,
        code: "BAD_GATEWAY",
        message: "No se pudieron buscar fichas de Google en este momento",
      });
    }
  }),
  setGoogleReviewsConnection: tenantProcedure.input(googleReviewsConnectionSchema).mutation(async ({ ctx, input }) => {
    requirePermission(ctx.tenant, "branch.write");
    const branch = await assertBranchAccess({
      db: ctx.db,
      restaurantId: ctx.tenant.restaurantId,
      branchId: input.branchId,
    });
    const changed = branch.googlePlaceId !== input.placeId || branch.googleReviewsEnabled !== input.enabled;
    if (!changed) return { id: input.branchId };

    await updateGoogleReviewsConnection({
      db: ctx.db,
      restaurantId: ctx.tenant.restaurantId,
      branchId: input.branchId,
      enabled: input.enabled,
      placeId: input.placeId,
    });
    await bumpPublicContentVersionForBranch({
      db: ctx.db,
      env: ctx.env,
      restaurantId: ctx.tenant.restaurantId,
      branchId: input.branchId,
    });
    return { id: input.branchId };
  }),
  save: tenantProcedure.input(saveBranchSettingsSchema).mutation(async ({ ctx, input }) => {
    requirePermission(ctx.tenant, "branch.write");
    const branch = await assertBranchAccess({
      db: ctx.db,
      restaurantId: ctx.tenant.restaurantId,
      branchId: input.branchId,
    });
    const existingPhotos = await listBranchPhotos({ db: ctx.db, branchId: input.branchId });
    return imageSaveOperation({
      db: ctx.db,
      restaurantId: ctx.tenant.restaurantId,
      operationId: input.operationId,
      entityId: input.branchId,
      scope: "branches.save",
      input,
      save: async ({ statements }) => {
        const photos = input.imageChanges ? input.imageChanges.gallery : input.photos;
        if (photos) {
          const existingUrls = new Set(existingPhotos.map((photo) => photo.url));
          const newPhotos = photos.filter((photo) => !photo.url || !existingUrls.has(photo.url));
          const changesGallery =
            photos.length > Math.max(1, existingPhotos.length) ||
            newPhotos.some((photo) => photo.position !== 0) ||
            (newPhotos.length > 0 && photos.filter((photo) => photo.position === 0).length !== 1);
          if (changesGallery) await requireFeature(ctx, { feature: "branch.gallery", branchId: input.branchId });
        }
        const images = await prepareBranchImageSave({
          db: ctx.db,
          env: ctx.env,
          restaurantId: ctx.tenant.restaurantId,
          branchId: input.branchId,
          existingLogo: branch.logoUrl,
          existingPhotos,
          logoUrl: input.info.logoUrl,
          logoUploadId: input.info.logoUploadId,
          photos: input.photos,
          changes: input.imageChanges,
        });
        await saveBranchSettings({
          db: ctx.db,
          restaurantId: ctx.tenant.restaurantId,
          branchId: input.branchId,
          timezone: input.timezone,
          legal: input.legal,
          info: { ...input.info, logoUrl: images.logoUrl },
          preserveLogo: images.preserveLogo,
          preservePhotos: images.preservePhotos,
          statements: [...statements, ...images.statements],
          schedules: input.schedules,
          photos: images.photos,
        });

        await bumpPublicContentVersionForRestaurant({
          db: ctx.db,
          env: ctx.env,
          restaurantId: ctx.tenant.restaurantId,
        });
        return { id: input.branchId };
      },
    });
  }),
});
