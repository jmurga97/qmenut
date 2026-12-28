import { branches } from "@qmenut/db/schema/branches";
import { customerRestaurants } from "@qmenut/db/schema/customers";
import { categories, dishes, ingredients } from "@qmenut/db/schema/menu";
import { branchOrderingSettings, orders } from "@qmenut/db/schema/ordering";
import { promotions } from "@qmenut/db/schema/promotions";
import { restaurantUsers } from "@qmenut/db/schema/restaurants";
import { afterEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";

import {
  createApiHarness,
  expectTrpcError,
  safeTestTimeZone,
  seedAllDaySchedules,
  seedMember,
  seedTenant,
} from "../../test-helpers/api-test-harness";

import type { ApiTestHarness } from "../../test-helpers/api-test-harness";

describe("tenant isolation", () => {
  let harness: ApiTestHarness | null = null;

  afterEach(() => {
    harness?.close();
    harness = null;
  });

  test("restaurant A cannot read or mutate restaurant B's menu, categories, dishes, or ingredients", async () => {
    harness = createApiHarness();
    const { db } = harness;
    const tenantA = await seedTenant({ db, id: "alpha" });
    const tenantB = await seedTenant({ db, id: "beta" });

    const callerA = harness.caller({ session: tenantA.owner.session });
    const callerB = harness.caller({ session: tenantB.owner.session });

    const catB = await callerB.admin.menu.categories.create({
      branchId: tenantB.branchId,
      data: { name: "Tapas Beta", position: 0, isActive: true, recurringStartMinute: null, recurringEndMinute: null },
    });
    const dishB = await callerB.admin.menu.dishes.create({
      branchId: tenantB.branchId,
      data: {
        categoryId: catB.id,
        name: "Croquetas Beta",
        price: 950,
        position: 0,
        isActive: true,
        isRecommended: false,
        isFeatured: false,
      },
    });
    const ingredientB = await callerB.admin.menu.taxonomy.createIngredient({
      name: "Queso Beta",
      price: 150,
      isActive: true,
    });

    // Reads across tenant boundary return NOT_FOUND or empty (never B's rows).
    await expectTrpcError({
      promise: callerA.admin.menu.categories.list({ branchId: tenantB.branchId }),
      code: "NOT_FOUND",
    });
    await expectTrpcError({
      promise: callerA.admin.menu.dishes.list({ branchId: tenantB.branchId }),
      code: "NOT_FOUND",
    });
    await expectTrpcError({ promise: callerA.admin.menu.dishes.detail({ dishId: dishB.id }), code: "NOT_FOUND" });
    expect(await callerA.admin.menu.taxonomy.ingredients()).toEqual([]);

    // Mutations across tenant boundary fail with NOT_FOUND and never alter B's records.
    await expectTrpcError({
      promise: callerA.admin.menu.categories.create({
        branchId: tenantB.branchId,
        data: { name: "Injected", position: 1, isActive: true, recurringStartMinute: null, recurringEndMinute: null },
      }),
      code: "NOT_FOUND",
    });
    await expectTrpcError({
      promise: callerA.admin.menu.categories.update({
        categoryId: catB.id,
        data: { name: "Hacked", position: 0, isActive: false, recurringStartMinute: null, recurringEndMinute: null },
      }),
      code: "NOT_FOUND",
    });
    await callerA.admin.menu.categories.remove({ categoryId: catB.id });

    await expectTrpcError({
      promise: callerA.admin.menu.dishes.create({
        branchId: tenantB.branchId,
        data: {
          categoryId: catB.id,
          name: "Injected Dish",
          price: 100,
          position: 1,
          isActive: true,
          isRecommended: false,
          isFeatured: false,
        },
      }),
      code: "NOT_FOUND",
    });
    await expectTrpcError({
      promise: callerA.admin.menu.dishes.update({
        branchId: tenantB.branchId,
        dishId: dishB.id,
        data: {
          categoryId: catB.id,
          name: "Hacked Dish",
          price: 1,
          position: 0,
          isActive: false,
          isRecommended: false,
          isFeatured: false,
        },
      }),
      code: "NOT_FOUND",
    });
    await expectTrpcError({
      promise: callerA.admin.menu.dishes.setAvailability({
        branchId: tenantB.branchId,
        dishId: dishB.id,
        isActive: false,
      }),
      code: "NOT_FOUND",
    });
    await callerA.admin.menu.dishes.remove({ dishId: dishB.id });

    await expectTrpcError({
      promise: callerA.admin.menu.taxonomy.updateIngredient({
        ingredientId: ingredientB.id,
        data: { name: "Hacked Extra", price: 0, isActive: false },
      }),
      code: "NOT_FOUND",
    });
    await expectTrpcError({
      promise: callerA.admin.menu.taxonomy.removeIngredient({ ingredientId: ingredientB.id }),
      code: "NOT_FOUND",
    });

    // Verify all of restaurant B's menu rows are completely intact.
    const storedCategory = await db.select().from(categories).where(eq(categories.id, catB.id)).get();
    const storedDish = await db.select().from(dishes).where(eq(dishes.id, dishB.id)).get();
    const storedIngredient = await db.select().from(ingredients).where(eq(ingredients.id, ingredientB.id)).get();

    expect(storedCategory?.name).toBe("Tapas Beta");
    expect(storedCategory?.deletedAt).toBeNull();
    expect(storedDish?.name).toBe("Croquetas Beta");
    expect(storedDish?.price).toBe(950);
    expect(storedDish?.isActive).toBe(true);
    expect(storedDish?.deletedAt).toBeNull();
    expect(storedIngredient?.name).toBe("Queso Beta");
    expect(storedIngredient?.deletedAt).toBeNull();
  });

  test("restaurant A cannot read or modify restaurant B's branches, promotions, users, or billing", async () => {
    harness = createApiHarness();
    const { db } = harness;
    const tenantA = await seedTenant({ db, id: "alpha" });
    const tenantB = await seedTenant({ db, id: "beta" });
    const staffB = await seedMember({ db, restaurantId: tenantB.restaurantId, id: "staff_beta", roleCode: "staff" });

    const callerA = harness.caller({ session: tenantA.owner.session });
    const callerB = harness.caller({ session: tenantB.owner.session });

    const promoB = await callerB.admin.promotions.create({
      branchId: tenantB.branchId,
      data: {
        type: "percentage_discount",
        scope: "branch",
        name: "Happy Hour Beta",
        percentage: 20,
        specialPrice: null,
        buyQuantity: null,
        paidQuantity: null,
        priority: 0,
        startsAt: null,
        endsAt: null,
        isRecurring: false,
        recurringStartMinute: null,
        recurringEndMinute: null,
        status: "active",
      },
      targets: [],
    });

    // Branches
    await expectTrpcError({ promise: callerA.admin.branches.get({ branchId: tenantB.branchId }), code: "NOT_FOUND" });
    await expectTrpcError({
      promise: callerA.admin.branches.setGoogleReviewsConnection({
        branchId: tenantB.branchId,
        enabled: true,
        placeId: "ChIJfakeplaceid",
      }),
      code: "NOT_FOUND",
    });

    // Promotions
    await expectTrpcError({
      promise: callerA.admin.promotions.list({ branchId: tenantB.branchId }),
      code: "NOT_FOUND",
    });
    await expectTrpcError({ promise: callerA.admin.promotions.get({ promotionId: promoB.id }), code: "NOT_FOUND" });
    await expectTrpcError({
      promise: callerA.admin.promotions.setStatus({ promotionId: promoB.id, status: "inactive" }),
      code: "NOT_FOUND",
    });
    await callerA.admin.promotions.remove({ promotionId: promoB.id });

    // Users
    const usersVisibleToA = await callerA.admin.users.list();
    expect(usersVisibleToA.some((u) => u.membershipId === staffB.membershipId)).toBe(false);
    await expectTrpcError({
      promise: callerA.admin.users.updateRole({ membershipId: staffB.membershipId, roleCode: "admin" }),
      code: "NOT_FOUND",
    });
    await expectTrpcError({
      promise: callerA.admin.users.setActive({ membershipId: staffB.membershipId, isActive: false }),
      code: "NOT_FOUND",
    });
    await expectTrpcError({
      promise: callerA.admin.users.remove({ membershipId: staffB.membershipId }),
      code: "NOT_FOUND",
    });

    // Billing. B is on Basic without a trial, so only tenant scoping can stop A from starting one.
    await db.update(branches).set({ planCode: "basic" }).where(eq(branches.id, tenantB.branchId));
    const overviewA = await callerA.admin.billing.overview();
    expect(overviewA.branches.map((b) => b.branchId)).toEqual([tenantA.branchId]);
    await expectTrpcError({
      promise: callerA.admin.billing.startTrial({ branchId: tenantB.branchId }),
      code: "CONFLICT",
    });
    await expectTrpcError({
      promise: callerA.admin.billing.checkout({ branchId: tenantB.branchId, planCode: "business" }),
      code: "NOT_FOUND",
    });

    // Verify B's state is completely untouched.
    const branchB = await db.select().from(branches).where(eq(branches.id, tenantB.branchId)).get();
    const storedPromo = await db.select().from(promotions).where(eq(promotions.id, promoB.id)).get();
    const storedMember = await db
      .select()
      .from(restaurantUsers)
      .where(eq(restaurantUsers.id, staffB.membershipId))
      .get();

    expect(branchB?.planCode).toBe("basic");
    expect(branchB?.googleReviewsEnabled).toBe(false);
    expect(branchB?.googlePlaceId).toBeNull();
    expect(storedPromo?.status).toBe("active");
    expect(storedPromo?.deletedAt).toBeNull();
    expect(storedMember?.roleCode).toBe("staff");
    expect(storedMember?.isActive).toBe(true);
  });

  test("restaurant A cannot touch restaurant B's loyalty requests, redemptions, or reuse tokens across hosts", async () => {
    harness = createApiHarness();
    const { db } = harness;
    const tenantA = await seedTenant({ db, id: "alpha" });
    const tenantB = await seedTenant({ db, id: "beta" });

    const callerA = harness.caller({ session: tenantA.owner.session });
    const callerB = harness.caller({ session: tenantB.owner.session });
    const guest = harness.caller();

    await callerA.admin.loyalty.saveProgram({ isActive: true, ticketMedio: 1500, stampRequestLimit: 5 });
    await callerB.admin.loyalty.saveProgram({ isActive: true, ticketMedio: 2000, stampRequestLimit: 5 });
    const rewardB = await callerB.admin.loyalty.createReward({
      data: {
        name: "Postre gratis",
        cost: 2,
        type: "percentage_discount",
        percentage: 100,
        specialPrice: null,
        freeDishId: null,
        isActive: true,
      },
    });

    const cardA = await guest.loyalty.createCard({
      host: tenantA.host,
      email: "guest@test.local",
      consentAccepted: true,
    });
    const cardB = await guest.loyalty.createCard({
      host: tenantB.host,
      email: "guest@test.local",
      consentAccepted: true,
    });

    const { code: codeA } = await callerA.admin.loyalty.venueCode({ branchId: tenantA.branchId });
    const { code: codeB } = await callerB.admin.loyalty.venueCode({ branchId: tenantB.branchId });

    // Card token from A cannot be used on B's host.
    await expectTrpcError({
      promise: guest.loyalty.requestStamps({
        host: tenantB.host,
        cardToken: cardA.cardToken,
        venueCode: codeB,
        quantity: 1,
      }),
      code: "UNAUTHORIZED",
    });

    // Venue code from A cannot be used on B's host with B's card.
    await expectTrpcError({
      promise: guest.loyalty.requestStamps({
        host: tenantB.host,
        cardToken: cardB.cardToken,
        venueCode: codeA,
        quantity: 1,
      }),
      code: "BAD_REQUEST",
    });

    // Legitimate stamp request on B.
    const stampReqB = await guest.loyalty.requestStamps({
      host: tenantB.host,
      cardToken: cardB.cardToken,
      venueCode: codeB,
      quantity: 3,
    });

    // Restaurant A cannot read B's venue code, pending stamp requests, or accept/decline B's request.
    await expectTrpcError({
      promise: callerA.admin.loyalty.venueCode({ branchId: tenantB.branchId }),
      code: "NOT_FOUND",
    });
    await expectTrpcError({
      promise: callerA.admin.loyalty.pendingStampRequests({ branchId: tenantB.branchId }),
      code: "NOT_FOUND",
    });
    await expectTrpcError({
      promise: callerA.admin.loyalty.acceptStampRequest({ requestId: stampReqB.requestId, quantity: 3 }),
      code: "CONFLICT",
    });
    await expectTrpcError({
      promise: callerA.admin.loyalty.declineStampRequest({ requestId: stampReqB.requestId }),
      code: "CONFLICT",
    });

    // B accepts its own request and guest requests a redemption on B.
    await callerB.admin.loyalty.acceptStampRequest({ requestId: stampReqB.requestId, quantity: 3 });
    await expectTrpcError({
      promise: callerA.admin.loyalty.undoStampRequest({ requestId: stampReqB.requestId, branchId: tenantA.branchId }),
      code: "CONFLICT",
    });
    const redemptionB = await guest.loyalty.requestRedemption({
      host: tenantB.host,
      cardToken: cardB.cardToken,
      rewardId: rewardB.id,
    });

    // The guest can afford the reward in A too, so only tenant scoping can stop A from validating B's redemption.
    await db
      .update(customerRestaurants)
      .set({ stampsBalance: 10 })
      .where(eq(customerRestaurants.restaurantId, tenantA.restaurantId));

    // Restaurant A sees no pending redemptions and cannot reject or validate B's redemption.
    expect(await callerA.admin.loyalty.pendingRedemptions()).toEqual([]);
    await expectTrpcError({
      promise: callerA.admin.loyalty.rejectRedemption({ redemptionId: redemptionB.redemptionId }),
      code: "NOT_FOUND",
    });
    await expectTrpcError({
      promise: callerA.admin.loyalty.validateRedemption({
        redemptionId: redemptionB.redemptionId,
        branchId: tenantA.branchId,
      }),
      code: "CONFLICT",
    });
    await expectTrpcError({
      promise: callerA.admin.loyalty.validateRedemption({
        redemptionId: redemptionB.redemptionId,
        branchId: tenantB.branchId,
      }),
      code: "NOT_FOUND",
    });

    // B's pending redemption is still pending and can be validated by B.
    const validated = await callerB.admin.loyalty.validateRedemption({
      redemptionId: redemptionB.redemptionId,
      branchId: tenantB.branchId,
    });
    expect(validated.newBalance).toBe(1);

    // A cannot undo B's ledger transaction either.
    await expectTrpcError({
      promise: callerA.admin.loyalty.undo({ transactionId: validated.transactionId, branchId: tenantA.branchId }),
      code: "NOT_FOUND",
    });
  });

  test("restaurant A cannot list or transition restaurant B's orders, and order tokens are host-bound", async () => {
    harness = createApiHarness();
    const { db } = harness;
    const tenantA = await seedTenant({ db, id: "alpha", timezone: safeTestTimeZone() });
    const tenantB = await seedTenant({ db, id: "beta", timezone: safeTestTimeZone() });

    await seedAllDaySchedules({ db, branchId: tenantB.branchId });
    await db.insert(branchOrderingSettings).values({
      branchId: tenantB.branchId,
      restaurantId: tenantB.restaurantId,
      accessGranted: true,
      grantedAt: Date.now(),
      isEnabled: true,
      payOnline: false,
      payInPerson: true,
      prepMinutes: 15,
    });

    const callerA = harness.caller({ session: tenantA.owner.session });
    const callerB = harness.caller({ session: tenantB.owner.session });
    const guest = harness.caller();

    const catB = await callerB.admin.menu.categories.create({
      branchId: tenantB.branchId,
      data: { name: "Platos", position: 0, isActive: true, recurringStartMinute: null, recurringEndMinute: null },
    });
    const dishB = await callerB.admin.menu.dishes.create({
      branchId: tenantB.branchId,
      data: {
        categoryId: catB.id,
        name: "Bocata",
        price: 800,
        position: 0,
        isActive: true,
        isRecommended: false,
        isFeatured: false,
      },
    });

    const placed = await guest.ordering.place({
      host: tenantB.host,
      lines: [{ dishId: dishB.id, optionIds: [], extraIds: [], quantity: 1 }],
      pickup: { kind: "asap" },
      contact: { name: "Ana", phone: "612345678", email: "ana@test.local" },
      fulfillment: "pickup",
      payment: { option: "in_person" },
      expectedTotal: 800,
      locale: "es",
    });

    const orderB = await db.select().from(orders).where(eq(orders.branchId, tenantB.branchId)).get();
    expect(orderB).toBeDefined();
    if (!orderB) throw new Error("Expected seeded order");

    // Staff of A cannot read or act on B's orders.
    await expectTrpcError({ promise: callerA.admin.ordering.list({ branchId: tenantB.branchId }), code: "NOT_FOUND" });
    await expectTrpcError({
      promise: callerA.admin.ordering.accept({ branchId: tenantB.branchId, id: orderB.id }),
      code: "NOT_FOUND",
    });
    await expectTrpcError({
      promise: callerA.admin.ordering.accept({ branchId: tenantA.branchId, id: orderB.id }),
      code: "NOT_FOUND",
    });
    await expectTrpcError({
      promise: callerA.admin.ordering.reject({ branchId: tenantA.branchId, id: orderB.id }),
      code: "NOT_FOUND",
    });

    // Guest token issued for B does not resolve on A's host.
    await expectTrpcError({
      promise: guest.ordering.get({ host: tenantA.host, token: placed.token }),
      code: "NOT_FOUND",
    });
    await expectTrpcError({
      promise: guest.ordering.cancel({ host: tenantA.host, token: placed.token }),
      code: "NOT_FOUND",
    });

    // Order in B remains untouched in `received`.
    const stillReceived = await db.select().from(orders).where(eq(orders.id, orderB.id)).get();
    expect(stillReceived?.status).toBe("received");
  });

  test("spoofing activeRestaurantId cannot escalate into another restaurant, and Basic locks out non-owners", async () => {
    harness = createApiHarness();
    const { db } = harness;
    const tenantA = await seedTenant({ db, id: "alpha", planCode: "basic" });
    const tenantB = await seedTenant({ db, id: "beta", planCode: "business" });
    const staffA = await seedMember({ db, restaurantId: tenantA.restaurantId, id: "staff_alpha", roleCode: "staff" });

    // Owner of A sends activeRestaurantId = tenantB in session: must stay scoped to A, never B.
    const spoofedCaller = harness.caller({
      session: {
        user: tenantA.owner.session.user,
        activeRestaurantId: tenantB.restaurantId,
      },
    });
    const me = await spoofedCaller.admin.tenant.me();
    expect(me.restaurant.id).toBe(tenantA.restaurantId);
    expect(me.branches.map((b) => b.id)).toEqual([tenantA.branchId]);

    // Staff on Basic plan is blocked by tenantProcedure, while the Basic owner still has access.
    const staffCaller = harness.caller({ session: staffA.session });
    await expectTrpcError({ promise: staffCaller.admin.tenant.me(), code: "FORBIDDEN" });

    const ownerCaller = harness.caller({ session: tenantA.owner.session });
    const ownerMe = await ownerCaller.admin.tenant.me();
    expect(ownerMe.restaurant.id).toBe(tenantA.restaurantId);
  });

  test("on Business, staff and admins only reach what their role allows", async () => {
    harness = createApiHarness();
    const { db } = harness;
    const { restaurantId, branchId } = await seedTenant({ db, id: "roles" });
    const staff = await seedMember({ db, restaurantId, id: "staff_roles", roleCode: "staff" });
    const admin = await seedMember({ db, restaurantId, id: "admin_roles", roleCode: "admin" });
    const asStaff = harness.caller({ session: staff.session }).admin;
    const asAdmin = harness.caller({ session: admin.session }).admin;
    const program = { isActive: true, ticketMedio: 1500, stampRequestLimit: 5 };

    const forbidden = [
      () => asStaff.billing.overview(),
      () => asStaff.users.updateRole({ membershipId: staff.membershipId, roleCode: "admin" }),
      () => asStaff.loyalty.saveProgram(program),
      () => asStaff.branches.setGoogleReviewsConnection({ branchId, enabled: false, placeId: null }),
      () => asAdmin.billing.checkout({ branchId, planCode: "business" }),
      () => asAdmin.users.setActive({ membershipId: staff.membershipId, isActive: false }),
    ];
    for (const call of forbidden) await expectTrpcError({ promise: call(), code: "FORBIDDEN" });

    // Same callers, allowed actions: the rejections above come from the role, not from the session.
    expect(await asStaff.menu.categories.list({ branchId })).toEqual([]);
    await asAdmin.loyalty.saveProgram(program);
  });
});
