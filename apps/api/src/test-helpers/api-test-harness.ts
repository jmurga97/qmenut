import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { createDb } from "@qmenut/db/client";
import { users } from "@qmenut/db/schema/auth";
import { branches, branchSchedules } from "@qmenut/db/schema/branches";
import { branchSubscriptions, restaurantLanguages, restaurants, restaurantUsers } from "@qmenut/db/schema/restaurants";
import { TRPCError } from "@trpc/server";
import { Database } from "bun:sqlite";

import { appRouter } from "../trpc/router";
import { createCallerFactory } from "../trpc/trpc";

import type { PushMessage, RuntimeEnv } from "../config/env/schema";
import type { TrpcContext } from "../trpc/context";
import type { DrizzleDb } from "@qmenut/db/client";
import type { RestaurantRoleCode } from "@qmenut/db/repositories/restaurant-users.repository";
import type { PlanCode } from "@qmenut/permissions";

type SqliteParam = string | number | bigint | Uint8Array | null;

interface BoundStatement {
  sql: string;
  params: SqliteParam[];
}

/** D1 rejects a query with more bound parameters; plain SQLite takes thousands. */
const D1_MAX_PARAMS = 100;

const boundStatements = new WeakMap<D1PreparedStatement, BoundStatement>();

/** Single-step type assertion helper for partial Cloudflare/Stripe test doubles. */
export function asTestDouble<T>(value: unknown): T {
  return value as T;
}

export function extractRequestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  return input instanceof URL ? input.href : input.url;
}

export async function expectTrpcError({
  promise,
  code,
  message,
}: {
  promise: Promise<unknown>;
  code: TRPCError["code"];
  message?: string;
}): Promise<void> {
  try {
    await promise;
    throw new Error(`Expected TRPCError(${code}) but promise resolved`);
  } catch (error) {
    if (!(error instanceof TRPCError)) throw error;
    if (error.code !== code) {
      throw new Error(`Expected TRPCError(${code}) but received TRPCError(${error.code}): ${error.message}`, {
        cause: error,
      });
    }
    if (message !== undefined && error.message !== message) {
      throw new Error(`Expected message "${message}" but received "${error.message}"`, { cause: error });
    }
  }
}

function normalizeParam(value: unknown): SqliteParam {
  if (value === null || value === undefined) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string" || typeof value === "number" || typeof value === "bigint") return value;
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  throw new TypeError(`Unsupported SQLite parameter type: ${typeof value}`);
}

function makeD1Meta(changes: number, lastRowId: number) {
  return {
    changed_db: changes > 0,
    changes,
    duration: 0,
    last_row_id: lastRowId,
    rows_read: 0,
    rows_written: changes,
    size_after: 0,
  };
}

function executeInSqlite(sqlite: Database, { sql, params }: BoundStatement) {
  const query = sqlite.query(sql);
  if (query.columnNames.length > 0) {
    const results = query.all(...params) as Record<string, unknown>[];
    return { meta: makeD1Meta(0, 0), results, success: true as const };
  }
  const info = query.run(...params);
  return {
    meta: makeD1Meta(info.changes, Number(info.lastInsertRowid)),
    results: [] as Record<string, unknown>[],
    success: true as const,
  };
}

function createPreparedStatement({
  sqlite,
  sql,
  boundParams = [],
}: {
  sqlite: Database;
  sql: string;
  boundParams?: SqliteParam[];
}): D1PreparedStatement {
  const entry: BoundStatement = { sql, params: boundParams };
  const statement = asTestDouble<D1PreparedStatement>({
    bind(...values: unknown[]) {
      if (values.length > D1_MAX_PARAMS)
        throw new Error(`D1 allows ${D1_MAX_PARAMS} bound parameters, got ${values.length}`);
      return createPreparedStatement({ sqlite, sql, boundParams: values.map((v) => normalizeParam(v)) });
    },
    first(colName?: string) {
      const { results } = executeInSqlite(sqlite, entry);
      const row = results[0];
      if (!row) return Promise.resolve(null);
      return Promise.resolve(colName === undefined ? row : (row[colName] ?? null));
    },
    run() {
      return Promise.resolve(executeInSqlite(sqlite, entry));
    },
    all() {
      return Promise.resolve(executeInSqlite(sqlite, entry));
    },
    raw(options?: { columnNames?: boolean }) {
      const query = sqlite.query(sql);
      const rows = query.values(...boundParams);
      return Promise.resolve(options?.columnNames ? [query.columnNames, ...rows] : rows);
    },
  });
  boundStatements.set(statement, entry);
  return statement;
}

/** In-memory D1Database backed by bun:sqlite with atomic batch transactions and D1 meta fields. */
export function createSqliteD1(sqlite: Database): D1Database {
  const runBatch = sqlite.transaction((entries: BoundStatement[]) =>
    entries.map((entry) => executeInSqlite(sqlite, entry)),
  );

  return asTestDouble<D1Database>({
    prepare(query: string) {
      return createPreparedStatement({ sqlite, sql: query });
    },
    batch(statements: D1PreparedStatement[]) {
      const entries = statements.map((stmt) => {
        const entry = boundStatements.get(stmt);
        if (!entry) throw new Error("Unrecognized D1PreparedStatement in batch");
        return entry;
      });
      return Promise.resolve(runBatch(entries));
    },
    exec(query: string) {
      sqlite.run(query);
      return Promise.resolve({ count: 1, duration: 0 });
    },
    withSession() {
      throw new Error("D1 sessions are not supported in the unit test harness");
    },
    dump() {
      return Promise.resolve(sqlite.serialize().buffer as ArrayBuffer);
    },
  });
}

let migratedTemplate: Uint8Array | null = null;

function applyMigrationFile(sqlite: Database, filePath: string): void {
  const sqlText = readFileSync(filePath, "utf8");
  for (const chunk of sqlText.split("--> statement-breakpoint")) {
    if (chunk.trim()) sqlite.run(chunk);
  }
}

function getMigratedTemplate(): Uint8Array {
  if (migratedTemplate) return migratedTemplate;

  const sqlite = new Database(":memory:");
  // macOS system SQLite defaults this to ON, breaking Drizzle's table-renaming migrations. D1 has it OFF.
  sqlite.run("PRAGMA legacy_alter_table = OFF");
  const migrationsDir = new URL("../../migrations/", import.meta.url);
  const files = readdirSync(fileURLToPath(migrationsDir.href))
    .filter((name) => name.endsWith(".sql"))
    .toSorted((a, b) => a.localeCompare(b));

  for (const file of files) {
    applyMigrationFile(sqlite, fileURLToPath(new URL(file, migrationsDir).href));
  }

  migratedTemplate = sqlite.serialize();
  sqlite.close();
  return migratedTemplate;
}

export interface RecordedEmail {
  to: string;
  subject: string;
  text: string;
}

export interface TestSession {
  user: { id: string; email: string; name: string };
  activeRestaurantId?: string | null;
}

const makeCaller = createCallerFactory(appRouter);
export type ApiCaller = ReturnType<typeof makeCaller>;

export interface StoredMediaObject {
  body: Uint8Array;
  httpMetadata?: R2HTTPMetadata;
}

export interface ApiTestHarness {
  sqlite: Database;
  d1: D1Database;
  db: DrizzleDb;
  env: RuntimeEnv;
  mediaObjects: Map<string, StoredMediaObject>;
  themeKv: Map<string, string>;
  sentEmails: RecordedEmail[];
  queuedPushes: PushMessage[];
  caller: (options?: { session?: TestSession | null; headers?: Record<string, string>; url?: string }) => ApiCaller;
  close: () => void;
}

function createFakeKv(store: Map<string, string>): KVNamespace {
  return asTestDouble<KVNamespace>({
    get(key: string, type?: string) {
      const raw = store.get(key);
      if (raw === undefined) return Promise.resolve(null);
      return Promise.resolve(type === "json" ? (JSON.parse(raw) as unknown) : raw);
    },
    put(key: string, value: string) {
      store.set(key, value);
      return Promise.resolve();
    },
    delete(key: string) {
      store.delete(key);
      return Promise.resolve();
    },
  });
}

function createAllowLimiter(): RateLimit {
  return {
    limit() {
      return Promise.resolve({ success: true });
    },
  };
}

function toStoredBytes(value: ArrayBuffer | ArrayBufferView | string): Uint8Array {
  if (typeof value === "string") return new TextEncoder().encode(value);
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
}

function createFakeMediaBucket(store: Map<string, StoredMediaObject>): R2Bucket {
  return asTestDouble<R2Bucket>({
    // eslint-disable-next-line max-params -- R2Bucket.put contract.
    async put(key: string, value: ArrayBuffer | ArrayBufferView | string, options?: R2PutOptions) {
      const body = toStoredBytes(value);
      const httpMetadata = options?.httpMetadata instanceof Headers ? undefined : options?.httpMetadata;
      store.set(key, { body, httpMetadata });
      return asTestDouble<R2Object>({ key, size: body.byteLength, httpMetadata });
    },
    async head(key: string) {
      const entry = store.get(key);
      if (!entry) return null;
      return asTestDouble<R2Object>({ key, size: entry.body.byteLength, httpMetadata: entry.httpMetadata });
    },
    async get(key: string) {
      const entry = store.get(key);
      if (!entry) return null;
      return asTestDouble<R2ObjectBody>({
        key,
        size: entry.body.byteLength,
        httpMetadata: entry.httpMetadata,
        body: new Response(entry.body).body,
      });
    },
  });
}

function createFakeQueue(queuedPushes: PushMessage[]): RuntimeEnv["NOTIFICATIONS_QUEUE"] {
  return asTestDouble<RuntimeEnv["NOTIFICATIONS_QUEUE"]>({
    send(message: PushMessage) {
      queuedPushes.push(message);
      return Promise.resolve();
    },
    sendBatch(messages: Iterable<{ body: PushMessage }>) {
      for (const message of messages) queuedPushes.push(message.body);
      return Promise.resolve();
    },
  });
}

function createTestEnv({
  d1,
  mediaObjects,
  themeKv,
  sentEmails,
  queuedPushes,
  overrides,
}: {
  d1: D1Database;
  mediaObjects: Map<string, StoredMediaObject>;
  themeKv: Map<string, string>;
  sentEmails: RecordedEmail[];
  queuedPushes: PushMessage[];
  overrides?: Partial<RuntimeEnv>;
}): RuntimeEnv {
  return {
    ALLOWED_ORIGINS: ["http://localhost:5174"],
    BETTER_AUTH_SECRET: "test-better-auth-secret-32-chars-minimum",
    BETTER_AUTH_URL: "http://localhost:8787",
    DEEPL_API_KEY: undefined,
    DEEPL_API_URL: "https://api-free.deepl.com",
    DEV_FIXED_OTP: undefined,
    GEOCODING_LIMITER: createAllowLimiter(),
    PUBLIC_REVIEWS_LIMITER: createAllowLimiter(),
    DB: d1,
    SEND_EMAIL: asTestDouble<SendEmail>({
      send(email: RecordedEmail) {
        sentEmails.push(email);
        return Promise.resolve({ messageId: "test" });
      },
    }),
    REFERRAL_DELIVERY: "simulate",
    REFERRALS_APP_URL: "http://localhost:5176",
    REFERRAL_LIMITER: createAllowLimiter(),
    ACCESS_TEAM_DOMAIN: undefined,
    ACCESS_LAB_AUD: undefined,
    LAB_STAFF_EMAILS: [],
    LAB_DEV_STAFF_EMAIL: undefined,
    MEDIA_BUCKET: createFakeMediaBucket(mediaObjects),
    MEDIA_PUBLIC_URL: "https://media.qmenut.app",
    EXCHANGE_RATE_WORKER: undefined,
    TENANT_THEME: createFakeKv(themeKv),
    LOYALTY_TOKEN_SECRET: "test-loyalty-token-secret-at-least-32-bytes",
    LOYALTY_CODE_LIMITER: createAllowLimiter(),
    RESERVATION_LIMITER: createAllowLimiter(),
    ORDER_LIMITER: createAllowLimiter(),
    ORDER_EMAIL_LIMITER: createAllowLimiter(),
    SIGNUP_LIMITER: createAllowLimiter(),
    TRIAL_HOST_SUFFIX: ".localhost",
    TURNSTILE_SECRET_KEY: undefined,
    STRIPE_CONNECT_WEBHOOK_SECRET: "whsec_test_connect_secret",
    ORDERING_FAKE_PAYMENTS: undefined,
    STRIPE_COUPON_FOUNDER: "coupon_founder_test",
    // Unique secret per harness so StripeProvider never reuses a client bound to another test's fetch mock.
    STRIPE_SECRET_KEY: `sk_test_${crypto.randomUUID()}`,
    STRIPE_WEBHOOK_SECRET: "whsec_test_billing_secret",
    STRIPE_PRICE_BUSINESS: "price_test_business",
    ADMIN_APP_URL: "https://admin.qmenut.app",
    GOOGLE_PLACES_API_KEY: undefined,
    NODE_ENV: "test",
    NOTIFICATIONS_QUEUE: createFakeQueue(queuedPushes),
    ANALYTICS_SQL: undefined,
    VAPID_PUBLIC_KEY: undefined,
    VAPID_PRIVATE_KEY: undefined,
    VAPID_SUBJECT: undefined,
    ...overrides,
  };
}

function buildTestCaller({
  db,
  env,
  opts,
}: {
  db: DrizzleDb;
  env: RuntimeEnv;
  opts?: { session?: TestSession | null; headers?: Record<string, string>; url?: string };
}): ApiCaller {
  const session = opts?.session ?? null;
  const request = new Request(opts?.url ?? "https://api.qmenut.app/trpc", { headers: opts?.headers });
  const executionCtx = asTestDouble<ExecutionContext>({
    waitUntil: () => undefined,
    passThroughOnException: () => undefined,
    props: {},
  });
  const resolvedSession = session
    ? asTestDouble<Awaited<ReturnType<TrpcContext["getSession"]>>>({
        session: {
          activeRestaurantId: session.activeRestaurantId ?? null,
          createdAt: new Date(),
          expiresAt: new Date(Date.now() + 86_400_000),
          id: `sess_${session.user.id}`,
          token: `tok_${session.user.id}`,
          updatedAt: new Date(),
          userId: session.user.id,
        },
        user: {
          createdAt: new Date(),
          email: session.user.email,
          emailVerified: true,
          id: session.user.id,
          name: session.user.name,
          updatedAt: new Date(),
        },
      })
    : null;

  return makeCaller({
    auth: asTestDouble<TrpcContext["auth"]>({}),
    db,
    env,
    executionCtx,
    getSession: () => Promise.resolve(resolvedSession),
    request,
    resHeaders: new Headers(),
  });
}

export interface CreateApiHarnessOptions {
  envOverrides?: Partial<RuntimeEnv>;
}

export function createApiHarness(options?: CreateApiHarnessOptions): ApiTestHarness {
  const sqlite = Database.deserialize(getMigratedTemplate());
  sqlite.run("PRAGMA foreign_keys = ON");
  const d1 = createSqliteD1(sqlite);
  const db = createDb(d1);
  const mediaObjects = new Map<string, StoredMediaObject>();
  const themeKv = new Map<string, string>();
  const sentEmails: RecordedEmail[] = [];
  const queuedPushes: PushMessage[] = [];
  const env = createTestEnv({ d1, mediaObjects, themeKv, sentEmails, queuedPushes, overrides: options?.envOverrides });

  return {
    sqlite,
    d1,
    db,
    env,
    mediaObjects,
    themeKv,
    sentEmails,
    queuedPushes,
    caller: (opts) => buildTestCaller({ db, env, opts }),
    close: () => {
      sqlite.close();
    },
  };
}

export interface SeedTenantInput {
  db: DrizzleDb;
  id: string;
  name?: string;
  countryCode?: string;
  sourceCurrency?: string;
  timezone?: string;
  planCode?: PlanCode;
  customDomain?: string;
  isActive?: boolean;
  ownerEmail?: string;
  subscription?: {
    planCode: PlanCode;
    status: "trialing" | "active" | "past_due" | "canceled";
    stripeSubscriptionId?: string | null;
    currentPeriodEnd?: number | null;
    founder?: boolean;
  };
}

export interface SeededTenant {
  restaurantId: string;
  branchId: string;
  host: string;
  owner: {
    userId: string;
    membershipId: string;
    email: string;
    name: string;
    session: TestSession;
  };
}

export async function seedTenant(input: SeedTenantInput): Promise<SeededTenant> {
  const { db, id, subscription } = input;
  const now = Date.now();
  const name = input.name ?? `Restaurante ${id}`;
  const customDomain = input.customDomain ?? `${id}.qmenut.test`;
  const ownerEmail = input.ownerEmail ?? `owner-${id}@test.local`;
  const restaurantId = `rest_${id}`;
  const branchId = `branch_${id}`;
  const userId = `user_owner_${id}`;
  const membershipId = `member_owner_${id}`;
  const ownerName = `Owner ${id}`;

  await db.batch([
    db.insert(users).values({
      id: userId,
      name: ownerName,
      email: ownerEmail,
      emailVerified: true,
      createdAt: new Date(now),
      updatedAt: new Date(now),
    }),
    db.insert(restaurants).values({
      id: restaurantId,
      name,
      countryCode: input.countryCode ?? "ESP",
      sourceCurrency: input.sourceCurrency ?? "EUR",
      timezone: input.timezone ?? "Europe/Madrid",
      createdAt: now,
      updatedAt: now,
    }),
    db.insert(restaurantLanguages).values({ restaurantId, languageCode: "es", createdAt: now }),
    db.insert(restaurantUsers).values({
      id: membershipId,
      restaurantId,
      userId,
      roleCode: "owner",
      isActive: true,
      createdAt: now,
      updatedAt: now,
    }),
    db.insert(branches).values({
      id: branchId,
      restaurantId,
      name: `${name} Centro`,
      customDomain,
      planCode: input.planCode ?? "business",
      isActive: input.isActive ?? true,
      createdAt: now,
      updatedAt: now,
    }),
  ]);

  if (subscription) {
    await db.insert(branchSubscriptions).values({
      id: `sub_${id}`,
      restaurantId,
      branchId,
      planCode: subscription.planCode,
      status: subscription.status,
      stripeSubscriptionId: subscription.stripeSubscriptionId ?? null,
      currentPeriodEnd: subscription.currentPeriodEnd ?? null,
      founder: subscription.founder ?? false,
      createdAt: now,
      updatedAt: now,
    });
  }

  return {
    restaurantId,
    branchId,
    host: customDomain,
    owner: {
      userId,
      membershipId,
      email: ownerEmail,
      name: ownerName,
      session: { user: { id: userId, email: ownerEmail, name: ownerName }, activeRestaurantId: restaurantId },
    },
  };
}

export async function seedMember({
  db,
  restaurantId,
  id,
  roleCode,
  isActive = true,
}: {
  db: DrizzleDb;
  restaurantId: string;
  id: string;
  roleCode: RestaurantRoleCode;
  isActive?: boolean;
}) {
  const now = Date.now();
  const userId = `user_${id}`;
  const membershipId = `member_${id}`;
  const email = `${id}@test.local`;
  const name = `Member ${id}`;

  await db.batch([
    db.insert(users).values({
      id: userId,
      name,
      email,
      emailVerified: true,
      createdAt: new Date(now),
      updatedAt: new Date(now),
    }),
    db.insert(restaurantUsers).values({
      id: membershipId,
      restaurantId,
      userId,
      roleCode,
      isActive,
      createdAt: now,
      updatedAt: now,
    }),
  ]);

  return {
    userId,
    membershipId,
    email,
    name,
    session: {
      user: { id: userId, email, name },
      activeRestaurantId: restaurantId,
    } satisfies TestSession,
  };
}

/** Returns an IANA timezone whose local clock is never within 2 hours of midnight, preventing pickup slot flakes. */
export function safeTestTimeZone(): string {
  return new Date().getUTCHours() >= 22 ? "America/New_York" : "UTC";
}

export async function seedAllDaySchedules({ db, branchId }: { db: DrizzleDb; branchId: string }) {
  const rows = [1, 2, 3, 4, 5, 6, 7].map((dayOfWeek) => ({
    id: `sched_${branchId}_${dayOfWeek}`,
    branchId,
    dayOfWeek,
    openMinute: 0,
    closeMinute: 1439,
  }));
  await db.insert(branchSchedules).values(rows);
}
