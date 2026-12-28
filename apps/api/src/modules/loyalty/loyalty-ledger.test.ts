import { acceptOverdueStampRequests } from "@qmenut/db/repositories/loyalty-ledger.repository";
import { customerRestaurants, customerVisits } from "@qmenut/db/schema/customers";
import { loyaltyRedemptions, loyaltyStampRequests, loyaltyTransactions } from "@qmenut/db/schema/loyalty";
import { afterEach, describe, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";

import { REDEMPTION_TTL_MS } from "../../lib/loyalty/token";
import { createApiHarness, expectTrpcError, seedTenant } from "../../test-helpers/api-test-harness";

import type { ApiTestHarness } from "../../test-helpers/api-test-harness";

const HOUR_MS = 3_600_000;

describe("loyalty stamps, redemptions, and undo invariants", () => {
  let harness: ApiTestHarness | null = null;

  afterEach(() => {
    harness?.close();
    harness = null;
  });

  test("stamp requests enforce venue code, limit, partial accept, single handling, and cooldown with cancel bypass", async () => {
    harness = createApiHarness();
    const { db } = harness;
    const tenant = await seedTenant({ db, id: "loyalty_stamps" });
    const staff = harness.caller({ session: tenant.owner.session });
    const guest = harness.caller();

    await staff.admin.loyalty.saveProgram({ isActive: true, ticketMedio: 1800, stampRequestLimit: 4 });
    const card = await guest.loyalty.createCard({
      host: tenant.host,
      email: "client@test.local",
      consentAccepted: true,
    });
    const { code } = await staff.admin.loyalty.venueCode({ branchId: tenant.branchId });

    // Rejects wrong venue code and quantities above limit.
    await expectTrpcError({
      promise: guest.loyalty.requestStamps({
        host: tenant.host,
        cardToken: card.cardToken,
        venueCode: "0000",
        quantity: 1,
      }),
      code: "BAD_REQUEST",
    });
    await expectTrpcError({
      promise: guest.loyalty.requestStamps({
        host: tenant.host,
        cardToken: card.cardToken,
        venueCode: code,
        quantity: 5,
      }),
      code: "BAD_REQUEST",
    });

    // Guest creates a request, cancels it -> cooldown does NOT block a fresh request.
    const first = await guest.loyalty.requestStamps({
      host: tenant.host,
      cardToken: card.cardToken,
      venueCode: code,
      quantity: 2,
    });
    await guest.loyalty.cancelStampRequest({
      host: tenant.host,
      cardToken: card.cardToken,
      requestId: first.requestId,
    });

    const second = await guest.loyalty.requestStamps({
      host: tenant.host,
      cardToken: card.cardToken,
      venueCode: code,
      quantity: 4,
    });

    // While active (within 4h cooldown), a duplicate request is rejected.
    await expectTrpcError({
      promise: guest.loyalty.requestStamps({
        host: tenant.host,
        cardToken: card.cardToken,
        venueCode: code,
        quantity: 1,
      }),
      code: "CONFLICT",
    });

    // Staff cannot accept more than the guest claimed.
    await expectTrpcError({
      promise: staff.admin.loyalty.acceptStampRequest({ requestId: second.requestId, quantity: 5 }),
      code: "CONFLICT",
    });

    // Staff partially accepts 3 of 4 claimed stamps -> credits 3, records 1 earn tx and 1 visit.
    await staff.admin.loyalty.acceptStampRequest({ requestId: second.requestId, quantity: 3 });

    // Re-accepting or declining an already handled request fails (no double credit).
    await expectTrpcError({
      promise: staff.admin.loyalty.acceptStampRequest({ requestId: second.requestId, quantity: 3 }),
      code: "CONFLICT",
    });
    await expectTrpcError({
      promise: staff.admin.loyalty.declineStampRequest({ requestId: second.requestId }),
      code: "CONFLICT",
    });

    const state = await guest.loyalty.getCard({ host: tenant.host, cardToken: card.cardToken });
    expect(state.card.stampsBalance).toBe(3);

    const txs = await db
      .select()
      .from(loyaltyTransactions)
      .where(eq(loyaltyTransactions.restaurantId, tenant.restaurantId))
      .all();
    expect(txs).toHaveLength(1);
    expect(txs[0]?.type).toBe("earn");
    expect(txs[0]?.points).toBe(3);

    const visits = await db
      .select()
      .from(customerVisits)
      .where(eq(customerVisits.restaurantId, tenant.restaurantId))
      .all();
    expect(visits).toHaveLength(1);

    // The cooldown lasts four hours from the last request, whatever its outcome.
    const requestAgainAfter = async (elapsedMs: number) => {
      await db
        .update(loyaltyStampRequests)
        .set({ createdAt: Date.now() - elapsedMs })
        .where(eq(loyaltyStampRequests.id, second.requestId));
      return guest.loyalty.requestStamps({
        host: tenant.host,
        cardToken: card.cardToken,
        venueCode: code,
        quantity: 1,
      });
    };
    await expectTrpcError({ promise: requestAgainAfter(4 * HOUR_MS - 60_000), code: "CONFLICT" });
    const third = await requestAgainAfter(4 * HOUR_MS + 60_000);
    expect(third.requestId).not.toBe(second.requestId);
  });

  test("overdue stamp requests auto-accept after 12h even when the program is later turned off", async () => {
    harness = createApiHarness();
    const { db } = harness;
    const tenant = await seedTenant({ db, id: "loyalty_overdue" });
    const staff = harness.caller({ session: tenant.owner.session });
    const guest = harness.caller();

    await staff.admin.loyalty.saveProgram({ isActive: true, ticketMedio: 1500, stampRequestLimit: 5 });
    const card = await guest.loyalty.createCard({
      host: tenant.host,
      email: "overdue@test.local",
      consentAccepted: true,
    });
    const { code } = await staff.admin.loyalty.venueCode({ branchId: tenant.branchId });
    const { requestId } = await guest.loyalty.requestStamps({
      host: tenant.host,
      cardToken: card.cardToken,
      venueCode: code,
      quantity: 4,
    });

    // Turning the program off does not drop requests already made (ADR 0007).
    await staff.admin.loyalty.saveProgram({ isActive: false, ticketMedio: 1500, stampRequestLimit: 5 });

    const sweepAfter = async (elapsedMs: number) => {
      await db
        .update(loyaltyStampRequests)
        .set({ createdAt: Date.now() - elapsedMs })
        .where(eq(loyaltyStampRequests.id, requestId));
      await acceptOverdueStampRequests({ db, restaurantId: tenant.restaurantId });
      return db.select().from(loyaltyStampRequests).where(eq(loyaltyStampRequests.id, requestId)).get();
    };
    const tooEarly = await sweepAfter(12 * HOUR_MS - 60_000);
    expect(tooEarly?.status).toBe("pending");
    const reqRow = await sweepAfter(12 * HOUR_MS + 60_000);
    const cardRow = await db
      .select()
      .from(customerRestaurants)
      .where(
        and(
          eq(customerRestaurants.customerId, card.card.customerId),
          eq(customerRestaurants.restaurantId, tenant.restaurantId),
        ),
      )
      .get();

    expect(reqRow?.status).toBe("accepted");
    expect(reqRow?.autoAccepted).toBe(true);
    expect(reqRow?.acceptedQuantity).toBe(4);
    expect(reqRow?.handledBy).toBeNull();
    expect(cardRow?.stampsBalance).toBe(4);
  });

  test("redemptions enforce balance, single pending lock, TTL expiry, atomic rollback on CHECK failure, and no double spend", async () => {
    harness = createApiHarness();
    const { db } = harness;
    const tenant = await seedTenant({ db, id: "loyalty_redeem" });
    const staff = harness.caller({ session: tenant.owner.session });
    const guest = harness.caller();

    await staff.admin.loyalty.saveProgram({ isActive: true, ticketMedio: 2000, stampRequestLimit: 10 });
    const reward = await staff.admin.loyalty.createReward({
      data: {
        name: "Café gratis",
        cost: 5,
        type: "percentage_discount",
        percentage: 100,
        specialPrice: null,
        freeDishId: null,
        isActive: true,
      },
    });
    const card = await guest.loyalty.createCard({
      host: tenant.host,
      email: "redeem@test.local",
      consentAccepted: true,
    });
    const { code } = await staff.admin.loyalty.venueCode({ branchId: tenant.branchId });

    // Cannot redeem with 0 stamps.
    await expectTrpcError({
      promise: guest.loyalty.requestRedemption({ host: tenant.host, cardToken: card.cardToken, rewardId: reward.id }),
      code: "PRECONDITION_FAILED",
    });

    // Earn 6 stamps.
    const earnReq = await guest.loyalty.requestStamps({
      host: tenant.host,
      cardToken: card.cardToken,
      venueCode: code,
      quantity: 6,
    });
    await staff.admin.loyalty.acceptStampRequest({ requestId: earnReq.requestId, quantity: 6 });

    // Requesting redemption does not deduct balance yet, and blocks a second concurrent pending redemption.
    const r1 = await guest.loyalty.requestRedemption({
      host: tenant.host,
      cardToken: card.cardToken,
      rewardId: reward.id,
    });
    await expectTrpcError({
      promise: guest.loyalty.requestRedemption({ host: tenant.host, cardToken: card.cardToken, rewardId: reward.id }),
      code: "CONFLICT",
    });
    const cardWhilePending = await guest.loyalty.getCard({ host: tenant.host, cardToken: card.cardToken });
    expect(cardWhilePending.card.stampsBalance).toBe(6);

    // Expire r1 lazily: validation rejects and a new redemption becomes allowed.
    await db
      .update(loyaltyRedemptions)
      .set({ createdAt: Date.now() - REDEMPTION_TTL_MS - 10_000 })
      .where(eq(loyaltyRedemptions.id, r1.redemptionId));
    await expectTrpcError({
      promise: staff.admin.loyalty.validateRedemption({ redemptionId: r1.redemptionId, branchId: tenant.branchId }),
      code: "CONFLICT",
    });
    const expiredRow = await db
      .select()
      .from(loyaltyRedemptions)
      .where(eq(loyaltyRedemptions.id, r1.redemptionId))
      .get();
    expect(expiredRow?.status).toBe("expired");

    // New redemption r2; simulate balance dropping below cost before validation -> DB CHECK rolls back batch cleanly.
    const r2 = await guest.loyalty.requestRedemption({
      host: tenant.host,
      cardToken: card.cardToken,
      rewardId: reward.id,
    });
    await db
      .update(customerRestaurants)
      .set({ stampsBalance: 3 })
      .where(
        and(
          eq(customerRestaurants.customerId, card.card.customerId),
          eq(customerRestaurants.restaurantId, tenant.restaurantId),
        ),
      );
    await expectTrpcError({
      promise: staff.admin.loyalty.validateRedemption({ redemptionId: r2.redemptionId, branchId: tenant.branchId }),
      code: "CONFLICT",
    });

    // Verify atomic rollback: zero redeem tx written, balance still 3, redemption reverted to pending.
    const redeemTxsAfterAbort = await db
      .select()
      .from(loyaltyTransactions)
      .where(and(eq(loyaltyTransactions.restaurantId, tenant.restaurantId), eq(loyaltyTransactions.type, "redeem")))
      .all();
    expect(redeemTxsAfterAbort).toHaveLength(0);
    const r2AfterAbort = await db
      .select()
      .from(loyaltyRedemptions)
      .where(eq(loyaltyRedemptions.id, r2.redemptionId))
      .get();
    expect(r2AfterAbort?.status).toBe("pending");

    // Restore balance to 6 and validate cleanly -> deducts 5 -> balance 1; second validate fails (no double spend).
    await db
      .update(customerRestaurants)
      .set({ stampsBalance: 6 })
      .where(
        and(
          eq(customerRestaurants.customerId, card.card.customerId),
          eq(customerRestaurants.restaurantId, tenant.restaurantId),
        ),
      );
    const validated = await staff.admin.loyalty.validateRedemption({
      redemptionId: r2.redemptionId,
      branchId: tenant.branchId,
    });
    expect(validated.newBalance).toBe(1);

    await expectTrpcError({
      promise: staff.admin.loyalty.validateRedemption({ redemptionId: r2.redemptionId, branchId: tenant.branchId }),
      code: "CONFLICT",
    });
    const cardAfterValidate = await guest.loyalty.getCard({ host: tenant.host, cardToken: card.cardToken });
    expect(cardAfterValidate.card.stampsBalance).toBe(1);
  });

  test("undoing accepted stamps, spent stamps, declined requests, and validated redemptions preserves exact balance", async () => {
    harness = createApiHarness();
    const { db } = harness;
    const tenant = await seedTenant({ db, id: "loyalty_undo" });
    const staff = harness.caller({ session: tenant.owner.session });
    const guest = harness.caller();

    await staff.admin.loyalty.saveProgram({ isActive: true, ticketMedio: 2000, stampRequestLimit: 10 });
    const reward = await staff.admin.loyalty.createReward({
      data: {
        name: "Tapa gratis",
        cost: 4,
        type: "percentage_discount",
        percentage: 100,
        specialPrice: null,
        freeDishId: null,
        isActive: true,
      },
    });
    const card = await guest.loyalty.createCard({
      host: tenant.host,
      email: "undo@test.local",
      consentAccepted: true,
    });
    const { code } = await staff.admin.loyalty.venueCode({ branchId: tenant.branchId });

    // 1. Declined request can be undone (reopened to pending), then accepted.
    const req1 = await guest.loyalty.requestStamps({
      host: tenant.host,
      cardToken: card.cardToken,
      venueCode: code,
      quantity: 5,
    });
    await staff.admin.loyalty.declineStampRequest({ requestId: req1.requestId });
    const reopened = await staff.admin.loyalty.undoStampRequest({
      requestId: req1.requestId,
      branchId: tenant.branchId,
    });
    expect(reopened.status).toBe("pending");

    await staff.admin.loyalty.acceptStampRequest({ requestId: req1.requestId, quantity: 5 });

    // 2. Redeem 4 stamps (balance 5 -> 1). Now undoing the 5-stamp earn must fail because stamps were spent.
    const redemption = await guest.loyalty.requestRedemption({
      host: tenant.host,
      cardToken: card.cardToken,
      rewardId: reward.id,
    });
    const redeemTx = await staff.admin.loyalty.validateRedemption({
      redemptionId: redemption.redemptionId,
      branchId: tenant.branchId,
    });
    expect(redeemTx.newBalance).toBe(1);

    await expectTrpcError({
      promise: staff.admin.loyalty.undoStampRequest({ requestId: req1.requestId, branchId: tenant.branchId }),
      code: "CONFLICT",
    });
    const cardAfterFailedUndo = await guest.loyalty.getCard({ host: tenant.host, cardToken: card.cardToken });
    expect(cardAfterFailedUndo.card.stampsBalance).toBe(1);
    const req1StillAccepted = await db
      .select()
      .from(loyaltyStampRequests)
      .where(eq(loyaltyStampRequests.id, req1.requestId))
      .get();
    expect(req1StillAccepted?.status).toBe("accepted");

    // 3. Undo the redemption via undoLoyaltyAction -> restores balance 1 -> 5 and marks redemption rejected.
    const undoneRedeem = await staff.admin.loyalty.undo({
      transactionId: redeemTx.transactionId,
      branchId: tenant.branchId,
    });
    expect(undoneRedeem.newBalance).toBe(5);
    const redemptionRow = await db
      .select()
      .from(loyaltyRedemptions)
      .where(eq(loyaltyRedemptions.id, redemption.redemptionId))
      .get();
    expect(redemptionRow?.status).toBe("rejected");

    // Undoing the same transaction a second time fails (idempotent).
    await expectTrpcError({
      promise: staff.admin.loyalty.undo({ transactionId: redeemTx.transactionId, branchId: tenant.branchId }),
      code: "CONFLICT",
    });

    // 4. Now that the 5 stamps are unspent again, undoing the accepted stamp request succeeds (5 -> 0, visit deleted, status -> declined).
    const undoneEarn = await staff.admin.loyalty.undoStampRequest({
      requestId: req1.requestId,
      branchId: tenant.branchId,
    });
    expect(undoneEarn.status).toBe("declined");
    const cardAfterEarnUndo = await guest.loyalty.getCard({ host: tenant.host, cardToken: card.cardToken });
    expect(cardAfterEarnUndo.card.stampsBalance).toBe(0);
    const visits = await db
      .select()
      .from(customerVisits)
      .where(eq(customerVisits.restaurantId, tenant.restaurantId))
      .all();
    expect(visits).toHaveLength(0);

    // An undone acceptance cannot be reopened to pending.
    await expectTrpcError({
      promise: staff.admin.loyalty.undoStampRequest({ requestId: req1.requestId, branchId: tenant.branchId }),
      code: "CONFLICT",
    });
  });
});
