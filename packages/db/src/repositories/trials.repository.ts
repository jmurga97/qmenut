import { INTERNAL_SUPPORT_ACCOUNTS } from "@qmenut/permissions";
import { and, count, desc, eq, gt, inArray, isNotNull, isNull, lte, sql } from "drizzle-orm";

import { normalizeTenantHost } from "../domain/tenant";
import { users } from "../schema/auth";
import { branches } from "../schema/branches";
import { branchSubscriptions, restaurantLanguages, restaurants, restaurantUsers } from "../schema/restaurants";
import { stands } from "../schema/stands";

import type { DrizzleDb } from "../client";
import type { PlanCode } from "@qmenut/permissions";
import type { BatchItem } from "drizzle-orm/batch";

const SHOWCASE_OWNER_EMAIL_LIKE = "showcase+%@qmenut.app";

// Admin Business trials and staff-activated plans share one shape: no Stripe subscription and an end date in
// `current_period_end`. Ops-created trials have no end date and never expire.

export async function isHostTaken({ db, host }: { db: DrizzleDb; host: string }): Promise<boolean> {
  const row = await db.select({ id: branches.id }).from(branches).where(eq(branches.customDomain, host)).get();
  return Boolean(row);
}

export async function hasAnyMembership({ db, userId }: { db: DrizzleDb; userId: string }): Promise<boolean> {
  const row = await db
    .select({ id: restaurantUsers.id })
    .from(restaurantUsers)
    .where(eq(restaurantUsers.userId, userId))
    .get();
  return Boolean(row);
}

export interface CreateSignupTenantInput {
  db: DrizzleDb;
  owner: { userId: string; phone: string; marketingConsent: boolean };
  restaurant: {
    name: string;
    countryCode: string;
    sourceCurrency: string;
    timezone: string;
    signupSource?: string | null;
  };
  host: string;
}

/** Same rows as `qmenut-ops create-tenant`, minus menu content: one published branch on free Basic. */
export async function createSignupTenant({
  db,
  owner,
  restaurant,
  host,
}: CreateSignupTenantInput): Promise<{ restaurantId: string; branchId: string }> {
  const now = Date.now();
  const restaurantId = crypto.randomUUID();
  const branchId = crypto.randomUUID();
  const supportEmails = INTERNAL_SUPPORT_ACCOUNTS.map((account) => account.email);
  const supportUsers = await db
    .select({ id: users.id })
    .from(users)
    .where(inArray(sql`lower(${users.email})`, supportEmails))
    .all();

  const statements: [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]] = [
    db
      .update(users)
      .set({ phone: owner.phone, marketingConsentAt: owner.marketingConsent ? now : null })
      .where(eq(users.id, owner.userId)),
    db.insert(restaurants).values({ id: restaurantId, ...restaurant, createdAt: now, updatedAt: now }),
    db.insert(restaurantLanguages).values({ restaurantId, languageCode: "es", createdAt: now }),
    db.insert(restaurantUsers).values({
      id: crypto.randomUUID(),
      restaurantId,
      userId: owner.userId,
      roleCode: "owner",
      createdAt: now,
      updatedAt: now,
    }),
    db.insert(branches).values({
      id: branchId,
      restaurantId,
      name: restaurant.name,
      customDomain: host,
      planCode: "basic",
      createdAt: now,
      updatedAt: now,
    }),
    // No end date: the branch can still start its one Business trial from Billing.
    db.insert(branchSubscriptions).values({
      id: crypto.randomUUID(),
      restaurantId,
      branchId,
      planCode: "basic",
      status: "active",
      currentPeriodEnd: null,
      createdAt: now,
      updatedAt: now,
    }),
  ];
  for (const support of supportUsers) {
    statements.push(
      db.insert(restaurantUsers).values({
        id: crypto.randomUUID(),
        restaurantId,
        userId: support.id,
        roleCode: "admin",
        createdAt: now,
        updatedAt: now,
      }),
    );
  }

  await db.batch(statements);
  return { restaurantId, branchId };
}

export interface ClaimableDemo {
  restaurantId: string;
  branchId: string;
  restaurantName: string;
  branchName: string;
  countryCode: string;
  demoHost: string;
  demoSlug: string;
  showcaseMembershipId: string;
}

export interface FindClaimableDemoInput {
  db: DrizzleDb;
  demoHostSuffix: string;
  slug?: string | null;
  name?: string | null;
  countryCode?: string | null;
  reservedSlugs: ReadonlySet<string>;
}

export interface ClaimedStand {
  code: number;
  label: string;
  opens: number;
  previousUrl: string;
  newUrl: string;
}

export interface ClaimDemoTenantInput {
  db: DrizzleDb;
  demo: ClaimableDemo;
  host: string;
  owner: { userId: string; phone: string; marketingConsent: boolean };
  signupSource: string;
  trialEndsAt: number;
}

export type ClaimDemoTenantResult =
  { claimed: false } | { claimed: true; restaurantId: string; branchId: string; stands: ClaimedStand[] };

function normalizeDemoText(value: string): string {
  return value
    .normalize("NFD")
    .replaceAll(/[\u0300-\u036F]/g, "")
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, " ")
    .trim();
}

function compactDemoKey(value: string): string {
  return normalizeDemoText(value).replaceAll(" ", "");
}

function parseStandHost(url: string): string | null {
  try {
    return normalizeTenantHost(new URL(url).hostname);
  } catch {
    return null;
  }
}

function rewriteStandUrl(url: string, nextHost: string): string {
  const parsed = new URL(url);
  parsed.hostname = nextHost;
  return parsed.href;
}

function pickClaimableDemo({
  candidates,
  suffix,
  slug,
  name,
}: {
  candidates: ClaimableDemo[];
  suffix: string;
  slug?: string | null;
  name?: string | null;
}): ClaimableDemo | null {
  const cleanSlug = slug?.trim().toLowerCase() ?? "";
  if (cleanSlug) {
    const expectedHost = normalizeTenantHost(`${cleanSlug}${suffix}`);
    const byHost = candidates.find((candidate) => candidate.demoHost === expectedHost);
    if (byHost) return byHost;
  }

  const normName = name ? normalizeDemoText(name) : "";
  if (normName.length >= 2) {
    const byName = candidates.find(
      (candidate) =>
        normalizeDemoText(candidate.restaurantName) === normName ||
        normalizeDemoText(candidate.branchName) === normName,
    );
    if (byName) return byName;
  }

  const compactQuery = compactDemoKey(name || cleanSlug);
  if (compactQuery.length >= 3) {
    const byCompact = candidates.find(
      (candidate) =>
        compactDemoKey(candidate.restaurantName) === compactQuery ||
        compactDemoKey(candidate.branchName) === compactQuery ||
        compactDemoKey(candidate.demoSlug) === compactQuery,
    );
    if (byCompact) return byCompact;
  }

  return null;
}

/** Finds an unclaimed outreach demo (`*.dev.<suffix>`, owned by `showcase+%@qmenut.app`) by slug or name. */
export async function findClaimableDemo({
  db,
  demoHostSuffix,
  slug,
  name,
  countryCode,
  reservedSlugs,
}: FindClaimableDemoInput): Promise<ClaimableDemo | null> {
  const suffix = demoHostSuffix.toLowerCase();
  const likePattern = `%${suffix}`;
  const conditions = [
    isNull(branches.deletedAt),
    isNull(restaurants.deletedAt),
    isNotNull(branches.customDomain),
    sql`lower(${branches.customDomain}) LIKE ${likePattern}`,
    eq(restaurantUsers.roleCode, "owner"),
    eq(restaurantUsers.isActive, true),
    sql`lower(${users.email}) LIKE ${SHOWCASE_OWNER_EMAIL_LIKE}`,
  ];
  if (countryCode) {
    conditions.push(eq(restaurants.countryCode, countryCode));
  }

  const rows = await db
    .select({
      restaurantId: restaurants.id,
      branchId: branches.id,
      restaurantName: restaurants.name,
      branchName: branches.name,
      countryCode: restaurants.countryCode,
      customDomain: branches.customDomain,
      showcaseMembershipId: restaurantUsers.id,
    })
    .from(branches)
    .innerJoin(restaurants, eq(restaurants.id, branches.restaurantId))
    .innerJoin(restaurantUsers, eq(restaurantUsers.restaurantId, restaurants.id))
    .innerJoin(users, eq(users.id, restaurantUsers.userId))
    .where(and(...conditions))
    .orderBy(branches.customDomain)
    .all();

  const candidates: ClaimableDemo[] = [];
  for (const row of rows) {
    const demoHost = row.customDomain ? normalizeTenantHost(row.customDomain) : "";
    if (!demoHost.endsWith(suffix)) continue;
    const demoSlug = demoHost.slice(0, -suffix.length);
    if (!demoSlug || demoSlug.includes(".") || reservedSlugs.has(demoSlug)) continue;
    candidates.push({
      restaurantId: row.restaurantId,
      branchId: row.branchId,
      restaurantName: row.restaurantName,
      branchName: row.branchName,
      countryCode: row.countryCode,
      demoHost,
      demoSlug,
      showcaseMembershipId: row.showcaseMembershipId,
    });
  }

  return pickClaimableDemo({ candidates, suffix, slug, name });
}

async function findStandsForHost({
  db,
  fromHost,
  toHost,
}: {
  db: DrizzleDb;
  fromHost: string;
  toHost: string;
}): Promise<ClaimedStand[]> {
  const allStands = await db.select().from(stands).all();
  const matched: ClaimedStand[] = [];
  for (const stand of allStands) {
    if (parseStandHost(stand.url) !== fromHost) continue;
    matched.push({
      code: stand.code,
      label: stand.label,
      opens: stand.opens,
      previousUrl: stand.url,
      newUrl: rewriteStandUrl(stand.url, toHost),
    });
  }
  return matched;
}

/** Hands an outreach demo over to its real owner on a 14-day Business trial, moving its host and NFC stands. */
export async function claimDemoTenant({
  db,
  demo,
  host,
  owner,
  signupSource,
  trialEndsAt,
}: ClaimDemoTenantInput): Promise<ClaimDemoTenantResult> {
  const now = Date.now();
  // Compare-and-set on the demo host guarantees only one concurrent signup can claim this demo.
  const claimedBranch = await db
    .update(branches)
    .set({ customDomain: host, planCode: "business", isActive: true, updatedAt: now })
    .where(
      and(
        eq(branches.id, demo.branchId),
        eq(branches.restaurantId, demo.restaurantId),
        eq(branches.customDomain, demo.demoHost),
        isNull(branches.deletedAt),
      ),
    )
    .returning({ id: branches.id })
    .get();

  if (!claimedBranch) {
    return { claimed: false };
  }

  const supportEmails = INTERNAL_SUPPORT_ACCOUNTS.map((account) => account.email);
  const [supportUsers, matchedStands] = await Promise.all([
    db
      .select({ id: users.id })
      .from(users)
      .where(inArray(sql`lower(${users.email})`, supportEmails))
      .all(),
    findStandsForHost({ db, fromHost: demo.demoHost, toHost: host }),
  ]);

  const statements: [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]] = [
    db
      .update(users)
      .set({ phone: owner.phone, marketingConsentAt: owner.marketingConsent ? now : null })
      .where(eq(users.id, owner.userId)),
    db.update(restaurants).set({ signupSource, updatedAt: now }).where(eq(restaurants.id, demo.restaurantId)),
    db.delete(restaurantUsers).where(eq(restaurantUsers.id, demo.showcaseMembershipId)),
    db.insert(restaurantUsers).values({
      id: crypto.randomUUID(),
      restaurantId: demo.restaurantId,
      userId: owner.userId,
      roleCode: "owner",
      isActive: true,
      createdAt: now,
      updatedAt: now,
    }),
    upsertManualSubscriptionStatement({
      db,
      data: {
        restaurantId: demo.restaurantId,
        branchId: demo.branchId,
        planCode: "business",
        status: "trialing",
        endsAt: trialEndsAt,
        founder: false,
      },
    }),
    ...supportUsers.map((support) =>
      db
        .insert(restaurantUsers)
        .values({
          id: crypto.randomUUID(),
          restaurantId: demo.restaurantId,
          userId: support.id,
          roleCode: "admin",
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing(),
    ),
    ...matchedStands.map((stand) => db.update(stands).set({ url: stand.newUrl }).where(eq(stands.code, stand.code))),
  ];

  await db.batch(statements);
  return { claimed: true, restaurantId: demo.restaurantId, branchId: demo.branchId, stands: matchedStands };
}

export async function countFounders(db: DrizzleDb): Promise<number> {
  const row = await db
    .select({ value: count() })
    .from(branchSubscriptions)
    .where(eq(branchSubscriptions.founder, true))
    .get();
  return row?.value ?? 0;
}

// The first owner of the restaurant; self-serve signups have exactly one.
const ownerField = <T>(column: typeof users.email | typeof users.name | typeof users.phone) => sql<T>`(
  SELECT ${column} FROM ${restaurantUsers} JOIN ${users} ON ${users.id} = ${restaurantUsers.userId}
  WHERE ${restaurantUsers.restaurantId} = ${branchSubscriptions.restaurantId} AND ${restaurantUsers.roleCode} = 'owner'
  ORDER BY ${restaurantUsers.createdAt} LIMIT 1
)`;

const subscriptionRow = {
  restaurantId: branchSubscriptions.restaurantId,
  branchId: branchSubscriptions.branchId,
  restaurantName: restaurants.name,
  countryCode: restaurants.countryCode,
  signupSource: restaurants.signupSource,
  host: branches.customDomain,
  isActive: branches.isActive,
  planCode: branchSubscriptions.planCode,
  status: branchSubscriptions.status,
  endsAt: branchSubscriptions.currentPeriodEnd,
  founder: branchSubscriptions.founder,
  hasStripe: sql<boolean>`${branchSubscriptions.stripeSubscriptionId} IS NOT NULL`.mapWith(Boolean),
  ownerEmail: ownerField<string | null>(users.email),
  ownerName: ownerField<string | null>(users.name),
  ownerPhone: ownerField<string | null>(users.phone),
  createdAt: branchSubscriptions.createdAt,
  expiryNotice: branchSubscriptions.expiryNotice,
};

export type SubscriptionListRow = Awaited<ReturnType<typeof listSubscriptions>>[number];

// ponytail: whole table, newest first; paginate past a few thousand restaurants.
export async function listSubscriptions(db: DrizzleDb) {
  return db
    .select({ ...subscriptionRow, planCode: branches.planCode })
    .from(branchSubscriptions)
    .innerJoin(branches, eq(branches.id, branchSubscriptions.branchId))
    .innerJoin(restaurants, eq(restaurants.id, branchSubscriptions.restaurantId))
    .where(and(isNull(branches.deletedAt), isNull(restaurants.deletedAt)))
    .orderBy(desc(branchSubscriptions.createdAt))
    .all();
}

/** Subscriptions we bill outside Stripe (admin trials and staff-activated plans) whose end date falls in (after, until]. */
export async function listManualSubscriptionsEnding({
  db,
  after,
  until,
}: {
  db: DrizzleDb;
  after: number;
  until: number;
}) {
  return db
    .select(subscriptionRow)
    .from(branchSubscriptions)
    .innerJoin(branches, eq(branches.id, branchSubscriptions.branchId))
    .innerJoin(restaurants, eq(restaurants.id, branchSubscriptions.restaurantId))
    .where(
      and(
        isNull(branchSubscriptions.stripeSubscriptionId),
        eq(branchSubscriptions.planCode, "business"),
        inArray(branchSubscriptions.status, ["trialing", "active"]),
        isNotNull(branchSubscriptions.currentPeriodEnd),
        gt(branchSubscriptions.currentPeriodEnd, after),
        lte(branchSubscriptions.currentPeriodEnd, until),
        isNull(branches.deletedAt),
      ),
    )
    .all();
}

export async function expireManualSubscription({ db, row }: { db: DrizzleDb; row: SubscriptionListRow }) {
  if (row.endsAt === null || (row.status !== "trialing" && row.status !== "active")) return;
  const match = and(
    eq(branchSubscriptions.branchId, row.branchId),
    eq(branchSubscriptions.planCode, "business"),
    eq(branchSubscriptions.status, row.status),
    eq(branchSubscriptions.currentPeriodEnd, row.endsAt),
    isNull(branchSubscriptions.stripeSubscriptionId),
  );
  const now = Date.now();
  const stillExpired = sql`exists (select 1 from ${branchSubscriptions} where ${match})`;
  const branchMatches = and(eq(branches.id, row.branchId), stillExpired);
  // Free Basic is single-location (`assertPlanAllowed`): one branch stays online on Basic, several go dark.
  const multiBranch = sql`(select count(*) from ${branches} b where b.restaurant_id = ${row.restaurantId} and b.deleted_at is null) > 1`;
  const isActive = sql`case when ${multiBranch} then 0 else ${branches.isActive} end`;
  await db.batch([
    db.update(branches).set({ isActive, planCode: "basic", updatedAt: now }).where(branchMatches),
    db
      .update(branchSubscriptions)
      .set({
        status: "canceled",
        expiryNotice: row.status === "trialing" ? "trial-ended" : "plan-ended",
        updatedAt: now,
      })
      .where(match),
  ]);
}

export async function listPendingExpiryNotices(db: DrizzleDb) {
  return db
    .select(subscriptionRow)
    .from(branchSubscriptions)
    .innerJoin(branches, eq(branches.id, branchSubscriptions.branchId))
    .innerJoin(restaurants, eq(restaurants.id, branchSubscriptions.restaurantId))
    .where(and(isNotNull(branchSubscriptions.expiryNotice), isNull(branches.deletedAt)))
    .all();
}

export async function clearExpiryNotice({ db, row }: { db: DrizzleDb; row: SubscriptionListRow }) {
  if (!row.expiryNotice || row.endsAt === null) return;
  await db
    .update(branchSubscriptions)
    .set({ expiryNotice: null })
    .where(
      and(
        eq(branchSubscriptions.branchId, row.branchId),
        eq(branchSubscriptions.expiryNotice, row.expiryNotice),
        eq(branchSubscriptions.currentPeriodEnd, row.endsAt),
        isNull(branchSubscriptions.stripeSubscriptionId),
      ),
    );
}

export interface ManualSubscriptionData {
  restaurantId: string;
  branchId: string;
  planCode: PlanCode;
  status: "trialing" | "active" | "canceled";
  endsAt: number | null;
  founder?: boolean;
}

/** Writes a subscription billed outside Stripe; clears any old Stripe link so the cron owns its end date. */
export function upsertManualSubscriptionStatement({ db, data }: { db: DrizzleDb; data: ManualSubscriptionData }) {
  const now = Date.now();
  const values = {
    planCode: data.planCode,
    status: data.status,
    currentPeriodEnd: data.endsAt,
    stripeSubscriptionId: null,
    stripePriceId: null,
    cancelAtPeriodEnd: false,
    expiryNotice: null,
    ...(data.founder === undefined ? {} : { founder: data.founder }),
    updatedAt: now,
  };
  return db
    .insert(branchSubscriptions)
    .values({
      id: crypto.randomUUID(),
      restaurantId: data.restaurantId,
      branchId: data.branchId,
      ...values,
      createdAt: now,
    })
    .onConflictDoUpdate({ target: branchSubscriptions.branchId, set: values });
}

/** Public menu on or off; an unpaid plan of a multi-branch restaurant goes dark but keeps every row. */
export function setBranchActiveStatement({
  db,
  restaurantId,
  branchId,
  isActive,
}: {
  db: DrizzleDb;
  restaurantId: string;
  branchId: string;
  isActive: boolean;
}): BatchItem<"sqlite"> {
  return db
    .update(branches)
    .set({ isActive, updatedAt: Date.now() })
    .where(and(eq(branches.id, branchId), eq(branches.restaurantId, restaurantId)));
}
