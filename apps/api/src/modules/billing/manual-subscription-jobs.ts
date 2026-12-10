import { createDb } from "@qmenut/db/client";
import { getBranch, listBranchPlanCodes } from "@qmenut/db/repositories/admin-branches.repository";
import {
  clearExpiryNotice,
  expireManualSubscription,
  listManualSubscriptionsEnding,
  listPendingExpiryNotices,
} from "@qmenut/db/repositories/trials.repository";
import * as Sentry from "@sentry/cloudflare";

import { syncBasicThemeFlag } from "./sync-subscription-state";
import { bumpPublicContentVersionForBranch } from "../../lib/public-content-version";

import type { RuntimeEnv } from "../../config/env/schema";
import type { SubscriptionListRow } from "@qmenut/db/repositories/trials.repository";

const DAY_MS = 86_400_000;
export const REMINDER_DAYS = 5;
const SEND_PATH = "https://email-worker.internal/send?productId=qmenut";

type NoticeKind = "trial-ending" | "trial-ended" | "plan-ending" | "plan-ended";

async function sendNotice({
  env,
  row,
  kind,
  menuOnline,
}: {
  env: RuntimeEnv;
  row: SubscriptionListRow;
  kind: NoticeKind;
  /** Whether the public menu stays published on free Basic once the plan ends. */
  menuOnline: boolean;
}): Promise<void> {
  if (!row.ownerEmail) return;
  const response = await env.EMAIL_WORKER.fetch(SEND_PATH, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      template: "trial-notice",
      fromProfile: "qmenut-default",
      to: row.ownerEmail,
      data: {
        kind,
        restaurantName: row.restaurantName,
        ownerName: row.ownerName ?? "",
        daysLeft: REMINDER_DAYS,
        menuOnline,
        panelUrl: `${env.ADMIN_APP_URL}/billing`,
      },
      metadata: { requestId: crypto.randomUUID(), source: "trial-notice" },
    }),
  });
  if (!response.ok) throw new Error(`El worker de correo rechazó ${kind} (${response.status})`);
}

async function finishExpiry({
  env,
  db,
  row,
}: {
  env: RuntimeEnv;
  db: ReturnType<typeof createDb>;
  row: SubscriptionListRow;
}) {
  const branch = await getBranch({ db, restaurantId: row.restaurantId, branchId: row.branchId });
  if (!branch || !row.expiryNotice) return;
  if (branch.customDomain) await syncBasicThemeFlag({ env, host: branch.customDomain, planCode: branch.planCode });
  await bumpPublicContentVersionForBranch({ db, env, restaurantId: row.restaurantId, branchId: row.branchId });
  await sendNotice({ env, row, kind: row.expiryNotice, menuOnline: branch.isActive });
  await clearExpiryNotice({ db, row });
}

/**
 * Daily: plans billed outside Stripe (admin Business trials, staff-activated Venezuelan plans) get a reminder
 * five days before they end. Once they end the branch falls back to free Basic: a single branch stays online,
 * several go dark. Rows and menu stay; paying brings Business back.
 */
export async function runManualSubscriptionJobs(env: RuntimeEnv): Promise<void> {
  const db = createDb(env.DB);
  const now = Date.now();

  // ponytail: window-based, so one daily run sends one reminder; add a reminder_sent_at if the cron ever runs more often.
  const ending = await listManualSubscriptionsEnding({
    db,
    after: now + (REMINDER_DAYS - 1) * DAY_MS,
    until: now + REMINDER_DAYS * DAY_MS,
  });
  const expired = await listManualSubscriptionsEnding({ db, after: 0, until: now });

  const jobs = [
    ...ending.map((row) => async () => {
      const branchPlans = await listBranchPlanCodes({ db, restaurantId: row.restaurantId });
      const kind = row.status === "trialing" ? "trial-ending" : "plan-ending";
      await sendNotice({ env, row, kind, menuOnline: branchPlans.length <= 1 });
    }),
    ...expired.map((row) => () => expireManualSubscription({ db, row })),
  ];

  for (const job of jobs) {
    try {
      await job();
    } catch (error) {
      Sentry.captureException(error, { tags: { module: "manual-subscriptions" } });
    }
  }

  for (const row of await listPendingExpiryNotices(db)) {
    try {
      await finishExpiry({ env, db, row });
    } catch (error) {
      Sentry.captureException(error, { tags: { module: "manual-subscriptions" } });
    }
  }
}
