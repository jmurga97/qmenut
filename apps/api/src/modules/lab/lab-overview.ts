import { sql } from "drizzle-orm";

import type { TrpcContext } from "../../trpc/context";

interface Overview {
  participants: number;
  referrals: number;
  purchases: number;
  owedCents: number;
  paidCents: number;
  revenueCents: number;
}

/** Owed and paid come from the reward snapshots on each referral. */
export async function getOverview({ db }: Pick<TrpcContext, "db">): Promise<Overview | undefined> {
  return db.get<Overview>(sql`
    SELECT (SELECT count(*) FROM referral_participants) AS participants,
      count(*) AS referrals,
      coalesce(sum(status = 'approved'), 0) AS purchases,
      coalesce(sum(CASE WHEN status = 'approved' AND payout_status = 'unpaid' THEN reward_cents END), 0) AS owedCents,
      coalesce(sum(CASE WHEN payout_status = 'paid' THEN reward_cents END), 0) AS paidCents,
      coalesce(sum(CASE WHEN status = 'approved' THEN payment_cents END), 0) AS revenueCents
    FROM referrals`);
}
