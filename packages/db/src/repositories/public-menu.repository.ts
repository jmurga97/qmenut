import { and, asc, eq, getTableColumns, inArray, isNull, or } from "drizzle-orm";

import { getPromotionCandidateRows, getPromotionRows } from "./promotions.repository";
import { getTranslationRows } from "./translations.repository";
import { isUsableRestaurantExchangeRate } from "../domain/exchange-rates";
import { buildFaviconImageUrl, buildResponsiveImageVariants } from "../domain/image-transforms";
import { createBestPromotionMap, isPromotionLikeActiveNow } from "../domain/promotions";
import { mapBranch, mapContactBranch } from "../mappers/branch.mapper";
import { mapPromotion } from "../mappers/promotion.mapper";
import { createTranslationFieldMap, mapPublicCategories, mapPublicDishes } from "../mappers/public-menu.mapper";
import { branchPhotos, branches, branchSchedules } from "../schema/branches";
import { restaurantExchangeRates } from "../schema/exchange-rates";
import {
  allergens,
  categories,
  dishes,
  dishAllergens,
  dishAvailabilityWindows,
  dishExtras,
  dishTags,
  dishVariantGroups,
  dishVariantOptions,
  ingredients,
  tags,
} from "../schema/menu";
import { restaurants } from "../schema/restaurants";

import type { DrizzleDb } from "../client";
import type { IdsInput, ResolvedTenant, TenantIdsInput, TenantInput } from "../domain/tenant";
import type { PublicBranch, PublicBranchPhoto, PublicBranchSchedule, PublicContactBranch } from "../models/branch";
import type { PublicImageVariant } from "../models/image";
import type { PublicPromotion } from "../models/promotion";
import type { PublicLegalEntity, PublicMenuData } from "../models/public-menu";

export type { ResolvedTenant } from "../domain/tenant";
export { normalizeTenantHost } from "../domain/tenant";
export type { PublicBranch, PublicBranchPhoto, PublicBranchSchedule, PublicContactBranch } from "../models/branch";
export type {
  PublicAllergen,
  PublicCategory,
  PublicDish,
  PublicDishAvailabilityWindow,
  PublicDishExtra,
  PublicDishVariantGroup,
  PublicDishVariantOption,
  PublicLegalEntity,
  PublicMenuData,
  PublicTag,
} from "../models/public-menu";
export type { PublicDishPromotion, PublicPromotion } from "../models/promotion";
export type { PublicTranslation } from "../models/translation";
export { resolveTenantByHost } from "./tenant.repository";

export type CategoryRow = typeof categories.$inferSelect;
export type DishRow = typeof dishes.$inferSelect;
export type AvailabilityRow = typeof dishAvailabilityWindows.$inferSelect;
export type VariantGroupRow = typeof dishVariantGroups.$inferSelect;
export type VariantOptionRow = typeof dishVariantOptions.$inferSelect;

export interface TagRow {
  code: string | null;
  color: string | null;
  dishId: string;
  id: string;
  isSystem: boolean;
  label: string | null;
}

export interface AllergenRow {
  code: string;
  dishId: string;
  id: number;
}

export interface ExtraRow {
  dishId: string;
  id: string;
  name: string;
  position: number;
  price: number;
}

interface GetPublicMenuInput extends TenantInput {
  /** False on plans without time-based schedules: every active category is shown. */
  applySchedules: boolean;
  isDefaultLocale: boolean;
  locale: string;
  mediaPublicUrl?: string;
  nowMs: number;
  translatedTexts?: Map<string, Map<string, string>>;
}

async function getBranchRow({ db, tenant }: TenantInput) {
  return db
    .select({
      ...getTableColumns(branches),
      legalAddress: restaurants.legalAddress,
      dataProtectionEmail: restaurants.dataProtectionEmail,
      legalName: restaurants.legalName,
      countryCode: restaurants.countryCode,
      sourceCurrency: restaurants.sourceCurrency,
      taxId: restaurants.taxId,
      timeZone: restaurants.timezone,
      vesExchangeRate: restaurantExchangeRates.rate,
      vesPricesEnabled: restaurantExchangeRates.isEnabled,
    })
    .from(branches)
    .innerJoin(restaurants, eq(restaurants.id, branches.restaurantId))
    .leftJoin(restaurantExchangeRates, eq(restaurantExchangeRates.restaurantId, restaurants.id))
    .where(
      and(
        eq(branches.id, tenant.branchId),
        eq(branches.restaurantId, tenant.restaurantId),
        isNull(restaurants.deletedAt),
        isNull(branches.deletedAt),
        eq(branches.isActive, true),
      ),
    )
    .get();
}

async function getBranchPhotos({ db, tenant }: TenantInput): Promise<PublicBranchPhoto[]> {
  return db
    .select({
      id: branchPhotos.id,
      url: branchPhotos.url,
      position: branchPhotos.position,
    })
    .from(branchPhotos)
    .where(eq(branchPhotos.branchId, tenant.branchId))
    .orderBy(asc(branchPhotos.position), asc(branchPhotos.id))
    .all();
}

async function getBranchSchedules({ db, tenant }: TenantInput): Promise<PublicBranchSchedule[]> {
  return db
    .select({
      id: branchSchedules.id,
      dayOfWeek: branchSchedules.dayOfWeek,
      openMinute: branchSchedules.openMinute,
      closeMinute: branchSchedules.closeMinute,
    })
    .from(branchSchedules)
    .where(eq(branchSchedules.branchId, tenant.branchId))
    .orderBy(asc(branchSchedules.dayOfWeek), asc(branchSchedules.openMinute))
    .all();
}

async function getPublicContactBranches({ db, tenant }: TenantInput): Promise<PublicContactBranch[]> {
  const rows = await db
    .select()
    .from(branches)
    .where(and(eq(branches.restaurantId, tenant.restaurantId), isNull(branches.deletedAt), eq(branches.isActive, true)))
    .orderBy(asc(branches.createdAt), asc(branches.id))
    .all();

  if (rows.length === 0) {
    return [];
  }

  const schedules = await db
    .select({
      branchId: branchSchedules.branchId,
      closeMinute: branchSchedules.closeMinute,
      dayOfWeek: branchSchedules.dayOfWeek,
      id: branchSchedules.id,
      openMinute: branchSchedules.openMinute,
    })
    .from(branchSchedules)
    .where(
      inArray(
        branchSchedules.branchId,
        rows.map((row) => row.id),
      ),
    )
    .orderBy(asc(branchSchedules.branchId), asc(branchSchedules.dayOfWeek), asc(branchSchedules.openMinute))
    .all();
  const schedulesByBranch = Map.groupBy(schedules, (schedule) => schedule.branchId);
  const current = rows.find((row) => row.id === tenant.branchId);
  const orderedRows = current ? [current, ...rows.filter((row) => row.id !== tenant.branchId)] : rows;

  return orderedRows.map((row) =>
    mapContactBranch({
      row,
      schedules: (schedulesByBranch.get(row.id) ?? []).map(({ branchId: _branchId, ...schedule }) => schedule),
    }),
  );
}

async function getPublicBranchContext({ db, tenant }: TenantInput): Promise<{
  branch: PublicBranch;
  countryCode: string;
  legal: PublicLegalEntity;
  sourceCurrency: string;
  timeZone: string;
  vesExchangeRate: string | null;
  vesPricesEnabled: boolean;
} | null> {
  const row = await getBranchRow({ db, tenant });

  if (!row) {
    return null;
  }

  const [photos, schedules] = await Promise.all([getBranchPhotos({ db, tenant }), getBranchSchedules({ db, tenant })]);

  const vesExchangeRate =
    row.sourceCurrency === "USD" && isUsableRestaurantExchangeRate(row.vesExchangeRate) ? row.vesExchangeRate : null;

  return {
    branch: mapBranch({ row, photos, schedules, timeZone: row.timeZone }),
    countryCode: row.countryCode,
    legal: {
      address: row.legalAddress,
      dataProtectionEmail: row.dataProtectionEmail,
      name: row.legalName,
      taxId: row.taxId,
    },
    sourceCurrency: row.sourceCurrency,
    timeZone: row.timeZone,
    vesExchangeRate,
    vesPricesEnabled: row.vesPricesEnabled === true && vesExchangeRate !== null,
  };
}

async function getCategoryRows({ db, tenant }: TenantInput): Promise<CategoryRow[]> {
  return db
    .select()
    .from(categories)
    .where(
      and(
        eq(categories.branchId, tenant.branchId),
        eq(categories.restaurantId, tenant.restaurantId),
        isNull(categories.deletedAt),
        eq(categories.isActive, true),
      ),
    )
    .orderBy(asc(categories.position), asc(categories.id))
    .all();
}

async function getDishRows({ db, tenant }: TenantInput): Promise<DishRow[]> {
  return db
    .select()
    .from(dishes)
    .where(
      and(
        eq(dishes.branchId, tenant.branchId),
        eq(dishes.restaurantId, tenant.restaurantId),
        isNull(dishes.deletedAt),
        eq(dishes.isActive, true),
      ),
    )
    .orderBy(asc(dishes.position), asc(dishes.id))
    .all();
}

async function getAvailabilityRows({ db, ids }: IdsInput): Promise<AvailabilityRow[]> {
  if (ids.length === 0) {
    return [];
  }

  return db
    .select()
    .from(dishAvailabilityWindows)
    .where(inArray(dishAvailabilityWindows.dishId, ids))
    .orderBy(asc(dishAvailabilityWindows.dayOfWeek), asc(dishAvailabilityWindows.startMinute))
    .all();
}

async function getVariantGroupRows({ db, ids }: IdsInput): Promise<VariantGroupRow[]> {
  if (ids.length === 0) {
    return [];
  }

  return db
    .select()
    .from(dishVariantGroups)
    .where(inArray(dishVariantGroups.dishId, ids))
    .orderBy(asc(dishVariantGroups.position), asc(dishVariantGroups.id))
    .all();
}

async function getVariantOptionRows({ db, ids }: IdsInput): Promise<VariantOptionRow[]> {
  if (ids.length === 0) {
    return [];
  }

  return db
    .select()
    .from(dishVariantOptions)
    .where(and(inArray(dishVariantOptions.groupId, ids), eq(dishVariantOptions.isActive, true)))
    .orderBy(asc(dishVariantOptions.position), asc(dishVariantOptions.id))
    .all();
}

async function getTagRows({ db, ids, tenant }: TenantIdsInput): Promise<TagRow[]> {
  if (ids.length === 0) {
    return [];
  }

  const tagScopeFilter = or(isNull(tags.restaurantId), eq(tags.restaurantId, tenant.restaurantId));
  const tagFilter = and(inArray(dishTags.dishId, ids), tagScopeFilter);

  return db
    .select({
      dishId: dishTags.dishId,
      id: tags.id,
      code: tags.code,
      label: tags.label,
      color: tags.color,
      isSystem: tags.isSystem,
    })
    .from(dishTags)
    .innerJoin(tags, eq(dishTags.tagId, tags.id))
    .where(tagFilter)
    .orderBy(asc(tags.isSystem), asc(tags.label), asc(tags.code))
    .all();
}

async function getAllergenRows({ db, ids }: IdsInput): Promise<AllergenRow[]> {
  if (ids.length === 0) {
    return [];
  }

  return db
    .select({
      dishId: dishAllergens.dishId,
      id: allergens.id,
      code: allergens.code,
    })
    .from(dishAllergens)
    .innerJoin(allergens, eq(dishAllergens.allergenId, allergens.id))
    .where(inArray(dishAllergens.dishId, ids))
    .orderBy(asc(allergens.code))
    .all();
}

async function getExtraRows({ db, ids, tenant }: TenantIdsInput): Promise<ExtraRow[]> {
  if (ids.length === 0) {
    return [];
  }

  return db
    .select({
      dishId: dishExtras.dishId,
      id: ingredients.id,
      name: ingredients.name,
      price: ingredients.price,
      position: dishExtras.position,
    })
    .from(dishExtras)
    .innerJoin(ingredients, eq(dishExtras.ingredientId, ingredients.id))
    .where(
      and(
        inArray(dishExtras.dishId, ids),
        eq(ingredients.restaurantId, tenant.restaurantId),
        eq(ingredients.isActive, true),
        isNull(ingredients.deletedAt),
      ),
    )
    .orderBy(asc(dishExtras.position), asc(ingredients.name), asc(ingredients.id))
    .all();
}

async function loadPublicMenuRows({
  db,
  isDefaultLocale,
  locale,
  tenant,
}: {
  db: DrizzleDb;
  isDefaultLocale: boolean;
  locale: string;
  tenant: ResolvedTenant;
}) {
  const [categoryRows, contactBranches, dishRows, promotionRows] = await Promise.all([
    getCategoryRows({ db, tenant }),
    getPublicContactBranches({ db, tenant }),
    getDishRows({ db, tenant }),
    getPromotionRows({ db, tenant }),
  ]);
  const categoryIds = categoryRows.map((row) => row.id);
  const dishIds = dishRows.map((row) => row.id);
  const [availabilityRows, variantGroupRows, tagRows, allergenRows, extraRows, promotionCandidateRows] =
    await Promise.all([
      getAvailabilityRows({ db, ids: dishIds }),
      getVariantGroupRows({ db, ids: dishIds }),
      getTagRows({ db, tenant, ids: dishIds }),
      getAllergenRows({ db, ids: dishIds }),
      getExtraRows({ db, tenant, ids: dishIds }),
      getPromotionCandidateRows({ db, tenant, ids: dishIds }),
    ]);
  const variantOptionRows = await getVariantOptionRows({
    db,
    ids: variantGroupRows.map((row) => row.id),
  });
  const translationRows = isDefaultLocale
    ? []
    : await getTranslationRows({
        db,
        tenant,
        languageCode: locale,
        ids: [
          ...categoryIds,
          ...dishIds,
          ...extraRows.map((row) => row.id),
          ...variantGroupRows.map((row) => row.id),
          ...variantOptionRows.map((row) => row.id),
        ],
      });

  return {
    allergenRows,
    availabilityRows,
    categoryRows,
    contactBranches,
    dishRows,
    extraRows,
    promotionCandidateRows,
    promotionRows,
    tagRows,
    translationsByEntity: createTranslationFieldMap(translationRows),
    variantGroupRows,
    variantOptionRows,
  };
}

function buildPublicMenuImageVariants({
  branch,
  categoryRows,
  dishRows,
  mediaPublicUrl,
}: {
  branch: PublicBranch;
  categoryRows: Awaited<ReturnType<typeof getCategoryRows>>;
  dishRows: Awaited<ReturnType<typeof getDishRows>>;
  mediaPublicUrl?: string;
}) {
  const imageUrls = [
    ...branch.photos.map((photo) => photo.url),
    ...categoryRows.map((category) => category.imageUrl),
    ...dishRows.map((dish) => dish.imageUrl),
  ].filter((url): url is string => Boolean(url));
  const imageVariantsByCanonicalUrl = new Map<string, PublicImageVariant[]>();

  for (const canonicalUrl of new Set(imageUrls)) {
    const variants = buildResponsiveImageVariants({ canonicalUrl, mediaPublicUrl });
    if (variants) imageVariantsByCanonicalUrl.set(canonicalUrl, variants);
  }

  const branchWithVariants: PublicBranch = {
    ...branch,
    faviconUrl: buildFaviconImageUrl({ logoUrl: branch.logoUrl, mediaPublicUrl }),
    photos: branch.photos.map((photo): PublicBranchPhoto => {
      const variants = imageVariantsByCanonicalUrl.get(photo.url);

      return { ...photo, ...(variants && { variants }) };
    }),
  };

  return { branchWithVariants, imageVariantsByCanonicalUrl };
}

export async function getPublicMenu({
  applySchedules,
  db,
  isDefaultLocale,
  locale,
  mediaPublicUrl,
  nowMs,
  tenant,
  translatedTexts,
}: GetPublicMenuInput): Promise<PublicMenuData | null> {
  const branchContext = await getPublicBranchContext({ db, tenant });

  if (!branchContext) {
    return null;
  }

  const { branch, countryCode, legal, sourceCurrency, timeZone, vesExchangeRate, vesPricesEnabled } = branchContext;
  const rows = await loadPublicMenuRows({
    db,
    isDefaultLocale: isDefaultLocale || Boolean(translatedTexts),
    locale,
    tenant,
  });
  if (translatedTexts) rows.translationsByEntity = translatedTexts;
  const { branchWithVariants, imageVariantsByCanonicalUrl } = buildPublicMenuImageVariants({
    branch,
    categoryRows: rows.categoryRows,
    dishRows: rows.dishRows,
    mediaPublicUrl,
  });
  const activePromotions = rows.promotionRows
    .filter((row) => isPromotionLikeActiveNow({ promotion: row, nowMs, timeZone }))
    .map((row) => ({
      ...row,
      name: rows.translationsByEntity.get(row.id)?.get("name") ?? row.name,
      description: rows.translationsByEntity.get(row.id)?.get("description") ?? row.description,
    }));
  const promotionsById = new Map(activePromotions.map((row) => [row.id, row]));
  const visibleCategoryRows = rows.categoryRows.filter(
    (row) =>
      !applySchedules ||
      isPromotionLikeActiveNow({
        promotion: { ...row, isRecurring: true, startsAt: null, endsAt: null },
        nowMs,
        timeZone,
      }),
  );
  const bestPromotionsByDish = createBestPromotionMap({
    candidates: rows.promotionCandidateRows,
    nowMs,
    timeZone,
  });
  const dishesByCategory = mapPublicDishes({
    allergenRows: rows.allergenRows,
    availabilityRows: rows.availabilityRows,
    bestPromotionsByDish,
    dishRows: rows.dishRows,
    extraRows: rows.extraRows,
    imageVariantsByCanonicalUrl,
    promotionsById,
    tagRows: rows.tagRows,
    translationsByEntity: rows.translationsByEntity,
    variantGroupRows: rows.variantGroupRows,
    variantOptionRows: rows.variantOptionRows,
  });

  return {
    branch: branchWithVariants,
    categories: mapPublicCategories({
      categoryRows: visibleCategoryRows,
      dishesByCategory,
      imageVariantsByCanonicalUrl,
      translationsByEntity: rows.translationsByEntity,
    }),
    contactBranches: rows.contactBranches,
    countryCode,
    legal,
    promotions: activePromotions.map((row): PublicPromotion => mapPromotion(row)),
    sourceCurrency,
    vesExchangeRate,
    vesPricesEnabled,
  };
}
