# Architecture

Bun `1.5.0` monorepo. Everything runs on Cloudflare Workers; there is no other server.

## System

```mermaid
flowchart LR
  diner([Diner]) -->|tenant domain| web
  owner([Owner / staff]) --> admin
  visitor([Visitor]) --> landing

  subgraph qmenut
    web["apps/web<br/>qmenut-web<br/>SSR, Host → tenant"]
    admin["apps/admin<br/>qmenut-admin<br/>static SPA"]
    api["apps/api<br/>qmenut-api<br/>tRPC · auth · webhooks"]
  end

  subgraph qmenut_ops[qmenut-ops]
    lab["apps/lab<br/>qmenut-lab<br/>staff SPA, Access"]
    referrals["apps/referrals<br/>qmenut-referrals<br/>public SPA"]
    landing["apps/landing<br/>qmenut-landing<br/>Astro SSR"]
  end

  web -->|API_WORKER binding| api
  admin -->|tRPC + session cookie| api
  lab -->|API_WORKER binding| api
  referrals -->|API_WORKER binding| api
  web -. reads .-> kv[(TENANT_THEME KV)]
  api -->|only writer| kv
  api --> d1[(D1)]
  api --> q[[NOTIFICATIONS_QUEUE]]
  api -->|SEND_EMAIL| mail[Cloudflare Email]

  subgraph ming[Shared ming-* Workers, same account]
    image[ming-image-worker]
    fx[ming-exchange-rate-worker]
  end
  api -->|IMAGE_WORKER RPC| image
  api -->|EXCHANGE_RATE_WORKER| fx
  image --> r2[(R2 qmenut-media)]
```

| Worker             | Reads / writes                                                                                                         |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `qmenut-web`       | One Worker for every tenant domain. Reads `TENANT_THEME` directly, everything else via `API_WORKER`.                   |
| `qmenut-api`       | Only Worker that touches D1 and writes `TENANT_THEME` (`src/lib/theme/tenant-theme-store.ts`).                         |
| `qmenut-admin`     | Static assets with SPA fallback. Calls `api.qmenut.app` cross-origin with cookies.                                     |
| `qmenut-lab`       | In `../qmenut-ops`. Staff SPA behind Cloudflare Access; proxies `/trpc` to the API. [Referrals](domains/referrals.md). |
| `qmenut-referrals` | In `../qmenut-ops`. Public referral SPA; proxies `/trpc` to the API.                                                   |
| `qmenut-landing`   | In `../qmenut-ops`. Standalone marketing site. Production only.                                                        |

Rules:

- **Host is the tenant.** `branches.customDomain` ↔ request `Host`. No path, slug or wildcard. See [Custom domains](domains/custom-domains.md).
- **Browsers never call the API from a tenant domain cross-origin.** They hit same-origin `/trpc`, which `qmenut-web` proxies through `API_WORKER`.
- **Emails live in the API.** `src/lib/email/`: `email.ts` (frame, `sendEmail`), `account-emails.ts` (owners, staff), `guest-emails.ts` (diners, es/en).
- **One KV writer.** Lint (`no-restricted-properties`) rejects `TENANT_THEME` outside the store; web types the binding read-only.
- **Same KV `preview_id` in api and web.** Locally, web persists into `apps/api/.wrangler/state`, keyed by that ID.

## API Worker

`apps/api/src/index.ts` exports three handlers:

```mermaid
flowchart TD
  fetch[fetch] --> o{path}
  o -->|OPTIONS| cors[CORS preflight]
  o -->|"/health"| h["status: ok"]
  o -->|"POST /webhooks/stripe"| s[handleStripeWebhook]
  o -->|"/api/auth/*"| ba[Better Auth]
  o -->|"/trpc"| t[appRouter]

  sched[scheduled] -->|"45 4 * * * (prod)"| an[Analytics Engine → D1 analytics + digest]
  sched -->|"* * * * *"| min[image outbox · notification maintenance · reservation jobs]

  queue[queue] -->|"qmenut-notifications*"| push[Web Push delivery]
  queue -->|"ming-msg-events-*"| msg[WhatsApp events]
```

A fresh context and Drizzle client are built per request (`createContext`). Never keep either in module scope.

### tRPC

`apps/api/src/trpc/router.ts`:

```text
appRouter
├─ auth · health
├─ menu · loyalty · reservations          public (diners)
├─ referrals                              public + participantProcedure
├─ stands                                 public (landing: qmenut.app/s/001–050 → the destination set in Lab › Soportes)
├─ lab.*                                  labProcedure (Cloudflare Access + staff allowlist)
└─ admin.*                                tenantProcedure
   analytics · tenant · menu · branches · exchangeRates · images · promotions · theme
   billing · loyalty · reservations · notifications · languages · translations · users · messaging
```

| Procedure            | Gate                                                                                   |
| -------------------- | -------------------------------------------------------------------------------------- |
| `publicProcedure`    | None. Tenant comes from the host.                                                      |
| `protectedProcedure` | Better Auth session.                                                                   |
| `tenantProcedure`    | Session + active membership → `ctx.tenant = { membershipId, restaurantId, roleCode }`. |

Clients never send a `restaurantId`. Branch-scoped mutations call `assertBranchAccess` (returns `NOT_FOUND`, not `FORBIDDEN`) and `requirePermission`. See [Multi-tenancy](domains/multi-tenancy.md).

Module layout: `apps/api/src/modules/<domain>/` → `*.router.ts`, one file per use case, `*-input.schema.ts` (Zod). Infra singletons (Stripe, plan catalog, KV store) live in `apps/api/src/lib/`. Clients import the `AppRouter` type from `@qmenut/api/router`.

## Data

- **D1 + Drizzle.** `createDb(d1)` in `packages/db/src/client.ts`, one per request.
- **Schema** in `packages/db/src/schema/`, reachable only through the barrel `index.ts` (Drizzle Kit ignores anything else).
- **Repositories** in `packages/db/src/repositories/*.repository.ts` take input objects and always filter by `restaurantId` and/or `branchId`.
- **Money** is integer minor units. **Time** is integer epoch ms.
- **Migrations**: schema → `db:generate` → SQL in `apps/api/migrations/` → Wrangler applies. See [Database migrations](operations/database-migrations.md).

```mermaid
erDiagram
  restaurants ||--o{ branches : has
  restaurants ||--o{ restaurant_users : "membership + role"
  users ||--o{ restaurant_users : ""
  branches ||--o{ categories : ""
  categories ||--o{ dishes : ""
  branches ||--o| branch_subscriptions : Stripe
  restaurants ||--o{ customer_restaurants : "loyalty card"
  customers ||--o{ customer_restaurants : ""
```

## Code layers

Each app's `src/` follows the same layers. The `boundaries` lint plugin fails the build on a wrong edge.

```mermaid
flowchart TD
  app["app/<br/>routes · bootstrap · composition"] --> features
  app --> shared
  app --> lib
  features["features/&lt;name&gt;/<br/>one vertical slice"] --> shared
  features --> lib
  shared["shared/<br/>used by ≥ 2 features"] --> lib
  lib["lib/<br/>clients, contracts"] --> packages
  shared --> packages
  features --> packages["packages/*"]
```

- A feature never imports another feature. Two features need the same thing → move it to `shared/<domain>/`.
- A page that stitches several features belongs in `app/`.
- A real boundary exception is a named policy in `.oxlintrc.jsonc`, never an inline disable. For other rules, one line can be exempt if it says why: `-- reason`.
- `packages/*` never import `apps/*`. `apps/web/src/server/` holds SSR-only code.

## Packages

| Package                | Contents                                                                                |
| ---------------------- | --------------------------------------------------------------------------------------- |
| `packages/db`          | Schema, repositories, models, mappers, domain logic.                                    |
| `packages/auth`        | Better Auth (email OTP) over Drizzle. Server entry + `./client`.                        |
| `packages/permissions` | `ROLE_CODES`, permission checks, plan feature keys. No dependencies.                    |
| `packages/ui`          | Lit web components, React wrappers, theme engine (`theme/`). See its `CONTRIBUTING.md`. |

## Tooling

| Concern    | Tool                                                                                                 |
| ---------- | ---------------------------------------------------------------------------------------------------- |
| Packages   | Bun workspaces, `bun.lock`. No npm/pnpm/yarn.                                                        |
| Tasks      | `bun run --filter '*'`: `dev`, `build`, `check` (`bun check` + `db:check`).                          |
| Format     | `bun fmt` (`prettier.config.js`, `.prettierignore`).                                                 |
| Lint       | `bun lint`, type-aware, no warnings (`.oxlintrc.jsonc`). Negative fixtures: `bun run lint:fixtures`. |
| Unit tests | `bun run test` (`apps` and `packages`).                                                              |
| E2E        | Playwright in `e2e/`. No CI. See [Testing](operations/testing.md).                                   |
| Deploy     | `bun run deploy --development \| --production`. See [Deployment](operations/deployment.md).          |

## Local ports

| Port | Process                     |
| ---- | --------------------------- |
| 8787 | API                         |
| 5173 | Web (Vite dev)              |
| 4011 | Web (production build, E2E) |
| 5174 | Admin                       |
| 5175 | Lab (`../qmenut-ops`)       |
| 5176 | Referrals (`../qmenut-ops`) |
| 4321 | Landing (`../qmenut-ops`)   |

## Key files

| Concern             | Path                                                       |
| ------------------- | ---------------------------------------------------------- |
| API entry           | `apps/api/src/index.ts`                                    |
| Router / procedures | `apps/api/src/trpc/router.ts`, `apps/api/src/trpc/trpc.ts` |
| Web SSR entry       | `apps/web/src/app/server.ts`                               |
| Schema / repos      | `packages/db/src/schema/`, `packages/db/src/repositories/` |
| Worker config       | `apps/*/wrangler.jsonc`                                    |
| Deploy orchestrator | `scripts/deploy.ts`                                        |
