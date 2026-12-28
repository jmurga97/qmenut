# Deployment

Product commands run from this repo; tenant and remote-DB commands run from the sibling `../qmenut-ops`.

> Run Wrangler as `bun run --cwd apps/<app> wrangler …`. It is installed only inside each app, pinned in its `package.json`. From the repo root, `bunx wrangler` can't find it, downloads `wrangler@latest` instead, and crashes (`Cannot find module 'blake3-wasm'`); its `--cwd` flag applies too late to help.

## One command

```bash
bun run deploy --development
```

```bash
bun run deploy --production
```

```mermaid
flowchart LR
  plan[Changed apps<br/>since deployed/env tag] --> git[Git state<br/>prod only] --> pre[Preflight<br/>qmenut-ops config check] --> gen[Types + route trees<br/>wrangler types · tsr] --> lint[Lint] --> check[Type check] --> unit[Unit tests] --> build[Build changed apps once<br/>target env vars] --> e2e[E2E<br/>reuses web build · dev: @critical · prod: full]
  e2e --> mig[D1 migrations<br/>Time Travel bookmark +<br/>row-count guard]
  mig --> deploy[Deploy pre-built changed apps<br/>api · web · admin · lab · referrals · landing prod only] --> tag[Move deployed/env tag to HEAD]
```

- This is the only way to ship: no Worker is connected to Workers Builds and there is no CI, so a push never deploys. Keep it that way: a push-triggered deploy skips lint, tests and D1 migrations.
- The environment flag is mandatory. The first failing step stops everything.
- Only apps whose code changed since the last successful deploy of that environment are deployed. The base is the local tag `deployed/<env>`, moved to `HEAD` on success. `apps/<app>/**` deploys that app; `packages/<pkg>/**` deploys the apps that depend on it; `docs/`, `e2e/`, hooks and lint config deploy nothing; any other root file (`bun.lock`, `scripts/deploy.ts`, `tsconfig.json`…) deploys everything. No tag (first run, other machine) → everything. Nothing changed → exits before the tests.
- `--plan` prints which apps would deploy and exits. `--all` deploys everything.
- E2E runs only when api, web or admin deploy (lab, referrals and landing have no E2E coverage).

### Git flow

- Small fixes and admin tweaks: commit on `develop`, `bun run deploy --development`.
- Bigger features: a `feat/*` branch. Deploy the branch itself to development to try it end to end (`bun run deploy --development` from the branch); merge into `develop` when done.
- Release: merge `develop` into `main`, push, `bun run deploy --production`.
- `--plan` shows which branch is live on that environment (`Ahora en development: feat/x · abc123 · 2 hours ago`). Development holds one branch at a time: the last deploy wins.
- A branch with migrations warns before deploying: they stay applied to the development D1 even if the branch is never merged.
- Production deploys only from a clean `main` equal to `origin/main`, and runs the full E2E suite (~8 min). Development runs only the `@critical` stories.
- Git hooks: `pre-commit` lints, `pre-push` type-checks.
- Production migrations are auto-confirmed (`--production` is the acknowledgement). `--allow-data-loss` and `--auto-rollback` are forwarded to the migration wrapper. `--skip-e2e` skips the Playwright step (unit tests still run).
- Build-time variables (`VITE_API_BASE_URL`, `VITE_DEV_FIXED_OTP`, `PUBLIC_API_URL`, `PUBLIC_TURNSTILE_SITE_KEY`) live in the map at the top of `scripts/deploy.ts`. Each changed app is compiled once with its target environment variables before E2E and D1 migrations; `deploy` only uploads the pre-built `dist/` artifacts.

## Environments

| Worker    | Development (`--env development`)                   | Production (`--env production`)             |
| --------- | --------------------------------------------------- | ------------------------------------------- |
| API       | `qmenut-api-dev` · `api.dev.qmenut.app`             | `qmenut-api` · `api.qmenut.app`             |
| Web       | `qmenut-web-dev` · `dev.qmenut.app`                 | `qmenut-web` · each tenant domain           |
| Admin     | `qmenut-admin-dev` · `admin.dev.qmenut.app`         | `qmenut-admin` · `admin.qmenut.app`         |
| Lab       | `qmenut-lab-dev` · `lab.dev.qmenut.app`             | `qmenut-lab` · `lab.qmenut.app`             |
| Referrals | `qmenut-referrals-dev` · `referidos.dev.qmenut.app` | `qmenut-referrals` · `referidos.qmenut.app` |
| Landing   | —                                                   | `qmenut-landing` · `qmenut.app`, `www`      |
| D1        | `qmenut-db-dev`                                     | `qmenut-db`                                 |

- Top-level Wrangler config = local dev. Named environments **do not inherit** vars, D1, KV, services, queues, rate limits or observability, so each block repeats them and pins `name` (otherwise you get `qmenut-api-production` and broken bindings).
- Resource IDs live in `apps/*/wrangler.jsonc`. The `TENANT_THEME` `id` must be identical in api and web for each environment.
- Rate limiters need no provisioning: namespaces `1001–1005` (prod), `2001–2005` (dev).
- Development keeps `REFERRAL_DELIVERY=simulate`: batches are marked sent and referral links are logged by the API instead of emailed. Production is `live`.
- Development sets `DEV_FIXED_OTP=true` (OTP `000000`) and `ALLOW_INDEXING=false` (noindex everywhere).

## Prerequisites

- `qmenut.app` active as a Cloudflare zone; `bun run --cwd apps/api wrangler login` on the target account.
- In the **same account** (service bindings do not cross accounts):
  - `ming-email-worker`, with the reservation templates `reservation-booked`, `reservation-reminder`, `reservation-cancelled` (each takes `locale` and `manageUrl`), the `referral-access` template, the `CampaignRpc` entrypoint and its `email-hooks.qmenut.app` webhook route. Deploy it before the API.
  - `ming-image-worker`, with the qmenut policy, buckets, notification, CORS and lifecycle (below).
  - `ming-exchange-rate-worker`.
  - `ming-msg-worker` only for the `/messaging` console (WhatsApp is on hold, [ADR 0003](../adr/0003-whatsapp-through-ming-msg-worker.md)).
- Stripe test + live accounts, Sentry projects (api, web, admin), a PostHog EU project, optional DeepL key.

## First-time provisioning

Replace `<sfx>` with nothing for production or `-dev` for development.

```bash
bun run --cwd apps/api wrangler d1 create qmenut-db<sfx>
bun run --cwd apps/api wrangler kv namespace create TENANT_THEME<sfx>
bun run --cwd apps/api wrangler queues create qmenut-notifications<sfx>
bun run --cwd apps/api wrangler queues create qmenut-notifications<sfx>-dlq
bun run --cwd apps/api wrangler queues create ming-msg-events-qmenut<sfx>
bun run --cwd apps/api wrangler queues create ming-msg-events-qmenut<sfx>-dlq
bun run --cwd apps/api wrangler queues create ming-email-events-qmenut<sfx>
bun run --cwd apps/api wrangler queues create ming-email-events-qmenut<sfx>-dlq
```

Copy the returned IDs into `apps/api/wrangler.jsonc` (D1, KV) and `apps/web/wrangler.jsonc` (KV). Leave the shared local `preview_id` unchanged.

Image storage, from `../ming-image-worker` (never put R2 credentials in qmenut):

```bash
bunx wrangler r2 bucket create qmenut-image-staging
bunx wrangler r2 bucket create qmenut-media
bunx wrangler r2 bucket notification create qmenut-image-staging --event-type object-create --queue ming-image-processing-production --prefix "products/qmenut/uploads/"
bunx wrangler r2 bucket cors set qmenut-image-staging --file examples/qmenut-staging-cors.json
bunx wrangler r2 bucket lifecycle add qmenut-image-staging qmenut-staging-fallback "products/qmenut/uploads/" --expire-days 1
```

Attach `qmenut-media` to `media.qmenut.app` as a public R2 domain. Keep staging private. Details: [Image uploads](image-uploads.md).

## Secrets (API only)

```bash
bun run --cwd apps/api wrangler secret put <NAME> --env <environment>
```

| Secret                                                   | Notes                                                                                               |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`, `LOYALTY_TOKEN_SECRET`             | Long random values. Different per environment.                                                      |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`             | Test mode in dev, live in prod.                                                                     |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Staff push. Without them push is off, inbox still works. Rotating the pair kills every push device. |
| `POSTHOG_PROJECT_ID`, `POSTHOG_PERSONAL_API_KEY`         | Nightly analytics materialization.                                                                  |
| `GOOGLE_PLACES_API_KEY`                                  | Address autocomplete and Google reviews.                                                            |
| `DEEPL_API_KEY`                                          | Optional; translations degrade without it.                                                          |
| `TURNSTILE_SECRET_KEY`                                   | Self-serve sign-up (`/empezar`). Without it every sign-up is refused; the rest of the API works.    |
| `STRIPE_COUPON_FOUNDER`                                  | Optional. Founder coupon for Business checkout (Spain); without it Checkout charges list price.     |

Generate a VAPID pair:

```bash
bun -e 'const k=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign"]);const b=(u)=>Buffer.from(u).toString("base64url");console.log("VAPID_PUBLIC_KEY="+b(new Uint8Array(await crypto.subtle.exportKey("raw",k.publicKey))));console.log("VAPID_PRIVATE_KEY="+(await crypto.subtle.exportKey("jwk",k.privateKey)).d)'
```

`VAPID_SUBJECT` is a contact URL such as `mailto:soporte@qmenut.app`.

> Never set `DEV_FIXED_OTP` in production. `create-auth.ts` ignores it there and the preflight rejects it.

## Build-time variables

Compiled into bundles; changing one means rebuild + redeploy.

| App     | Variables                                                                                                                                                                                                                                                                                                                                      |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web     | `VITE_SENTRY_DSN`, `VITE_POSTHOG_KEY`, `VITE_POSTHOG_HOST`. **Never** `VITE_API_BASE_URL` (browser uses same-origin `/trpc`). Indexing (`ALLOW_INDEXING`), template preview (`TEMPLATE_PREVIEW`), theme-preview parent origin, and PostHog/Sentry host filtering are resolved at runtime so one build serves E2E, development, and production. |
| Admin   | `VITE_API_BASE_URL`, `VITE_SENTRY_DSN`, `VITE_DEV_FIXED_OTP` (dev only).                                                                                                                                                                                                                                                                       |
| Landing | `PUBLIC_API_URL`, `PUBLIC_TURNSTILE_SITE_KEY` (production site key in `scripts/deploy.ts`; the landing deploy refuses an empty one).                                                                                                                                                                                                           |

Runtime `SENTRY_DSN` for api and web lives in each `wrangler.jsonc` environment.

### Web Worker quirk

`apps/web/vite.config.ts` emits one environment-agnostic bundle plus flat Wrangler deploy configs for every target (`dist/server/wrangler.local.json`, `wrangler.development.json`, `wrangler.production.json`, in addition to `wrangler.json` from `CLOUDFLARE_ENV`). That lets one build run in E2E and deploy to both `qmenut-web-dev` and `qmenut-web`:

```bash
VITE_API_BASE_URL='' VITE_ADMIN_ORIGIN='' bun run --cwd apps/web build
```

```bash
bun run --cwd apps/web wrangler deploy --config dist/server/wrangler.production.json
```

Do not pass `--env` to the deploy. The explicit empty `VITE_API_BASE_URL` and `VITE_ADMIN_ORIGIN` override a local `apps/web/.env`.

The Astro landing uses the same build-time environment selection. Its generated config is
`apps/landing/dist/server/wrangler.json`:

```bash
CLOUDFLARE_ENV=production bun run --cwd apps/landing build
bun run --cwd apps/landing wrangler deploy
```

Do not pass `--env` to the landing deploy after building. The landing does not use Astro sessions or
Cloudflare Images, so the adapter does not provision their bindings.

## Domains

| Hostname                       | Target                                                         |
| ------------------------------ | -------------------------------------------------------------- |
| `api.qmenut.app`               | `qmenut-api` (declared; `workers_dev = false`)                 |
| `admin.qmenut.app`             | `qmenut-admin`                                                 |
| `lab.qmenut.app`               | `qmenut-lab`, behind Cloudflare Access (below)                 |
| `referidos.qmenut.app`         | `qmenut-referrals`                                             |
| `email-hooks.qmenut.app`       | `ming-email-worker`, Instantly webhooks only                   |
| `qmenut.app`, `www.qmenut.app` | `qmenut-landing`                                               |
| `media.qmenut.app`             | R2 `qmenut-media` (not a Worker)                               |
| each `branches.customDomain`   | `qmenut-web` → Settings › Domains & Routes › Add custom domain |

- Admin and API must share the `qmenut.app` registrable domain (same-site cookies). Moving them apart needs `cookieMode: "cross-site"` in `apps/api/src/auth/create-auth.ts`.
- Tenant DNS must be on Cloudflare (or Cloudflare for SaaS). The attached hostname must equal `branches.customDomain` after normalization.

## Self-serve sign-ups (`*.qmenut.app`)

Workers **Custom Domains do not accept wildcards** (the Domains tab refuses `*`), and a zone allows at most 100 of them. Sign-ups use a wildcard **route** instead, set once in the dashboard (not in `wrangler.jsonc`: a deploy would sync routes and could drop the tenant custom domains attached by hand).

1. DNS › Add record: `AAAA` `*` → `100::`, **Proxied**.
2. Workers & Pages › `qmenut-web` › Domains & Routes › Add route: `*.qmenut.app/*`, zone `qmenut.app`.
3. Routes win over Custom Domains on the same host, so every other `qmenut.app` host needs a route with **Worker: None** (zone qmenut.app › Workers Routes › Add route): `api.qmenut.app/*`, `admin.qmenut.app/*`, `lab.qmenut.app/*`, `referidos.qmenut.app/*`, `email-hooks.qmenut.app/*`, `media.qmenut.app/*`, `www.qmenut.app/*`, `*.dev.qmenut.app/*`. The most specific route wins, and a route with no Worker falls through to the Custom Domain (or R2) behind it. Add one for every new non-tenant subdomain.
4. Check: `curl https://api.qmenut.app/health` → `{"status":"ok"}`, admin and lab load, a `media.qmenut.app` image loads, and `https://<any-new-slug>.qmenut.app` answers from `qmenut-web` (404 until it exists).
5. Turnstile › Add widget for `qmenut.app` and `www.qmenut.app` (managed). Site key → `turnstileSiteKey` in `scripts/deploy.ts`; secret → `TURNSTILE_SECRET_KEY`.
6. Stripe (Spain only; Venezuela pays the team): coupon `amount_off` 16 EUR, `duration: repeating`, 12 months, applies to the Business product → `STRIPE_COUPON_FOUNDER`.
7. Deploy `ming-email-worker` (templates `trial-welcome`, `trial-notice`) before the API.

The production deploy also updates `qmenut-web-dev` before publishing the landing: the landing's showcase frames the dev template tenants (`*.dev.qmenut.app`). Those tenants and their HTTPS certificates must remain available.

`*.dev.qmenut.app` is a second-level wildcard: Universal SSL does not cover it, so dev sign-ups need an Advanced Certificate. Test sign-up locally or in production.

## New tenant

```bash
bun run --cwd ../qmenut-ops tenant:create -- --file tenants/CUSTOMER.tenant.json --remote --env production
```

Writes KV, then D1, verifies both, and prints the custom-domain step. Intake checklist: [Restaurant intake](onboarding-intake.md).

Development demo tenant (set a real inbox in `tenants/development.tenant.json` first):

```bash
bun run --cwd ../qmenut-ops tenant:create -- --file tenants/development.tenant.json --remote --env development
```

```bash
bun run --cwd ../qmenut-ops tenant:load-content -- --file demo-tenants/tapas.content.json --host dev.qmenut.app --remote --env development
```

Never clone production D1 into development (sessions, live Stripe refs, customer data). Recreate tenants from fixtures. Extra dev tenants get their own hostname (`cafe.dev.qmenut.app`) attached to `qmenut-web-dev`.

## Lab access (Cloudflare Access)

Lab has no login of its own. Per environment:

1. Zero Trust › Access › Applications › Self-hosted: `lab.qmenut.app` (or `lab.dev.qmenut.app`), login method **One-time PIN**, policy _Allow_ for the staff emails.
2. Copy the team domain (`<team>.cloudflareaccess.com`) and the application **AUD tag** into `ACCESS_TEAM_DOMAIN` and `ACCESS_LAB_AUD` in that environment's API `vars`.
3. Set `LAB_STAFF_EMAILS` (comma-separated) in the same block. The API checks the Access JWT signature, audience and expiry, then this allowlist; an empty value or a missing Access setting keeps Lab closed.

Locally the API's `dev` script passes `LAB_DEV_STAFF_EMAIL=lab@qmenut.local`, which the top-level `LAB_STAFF_EMAILS` allows. It is ignored when `NODE_ENV` is production.

## Instantly (referral campaigns)

Needs an Instantly plan with API and webhooks (Hyper Growth or above) and sending mailboxes connected in the workspace. From `../ming-email-worker`:

```bash
bunx wrangler queues create ming-email-events-qmenut
bunx wrangler secret put INSTANTLY_API_KEY_QMENUT
bunx wrangler secret put INSTANTLY_WEBHOOK_SECRET
```

Put the mailboxes in `INSTANTLY_ACCOUNTS_QMENUT` (`wrangler.toml`). In Instantly create a webhook for all events to `https://email-hooks.qmenut.app/webhooks/instantly/qmenut` with header `Authorization: Bearer <INSTANTLY_WEBHOOK_SECRET>`. Details: [Referral campaigns](../domains/referrals.md).

## Stripe

1. Configure the Business recurring price in `STRIPE_PRICE_BUSINESS`, the only paid price.
2. Webhook `https://api.qmenut.app/webhooks/stripe` with `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_failed`.
3. Its signing secret → `STRIPE_WEBHOOK_SECRET`. Redeploy the API after changing price IDs.
4. Enable Connect (Connect → Get started), complete the platform profile and branding; without it `admin.payments.connect` fails. Do the same in test mode. Connect uses `STRIPE_SECRET_KEY` (see [Payments](../domains/payments.md)).
5. Enable subscription cancellations in the Stripe Customer Portal and set them to take effect at the end of the billing period.

`sync-subscription-state.ts` ignores unknown prices and subscriptions without `restaurantId`/`branchId` metadata.

## Crons

| Schedule     | Env       | Job                                                                                                                                 |
| ------------ | --------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `* * * * *`  | dev, prod | Image publication outbox, notification maintenance, reservation reminders, referral batch preparation and expired referral links    |
| `45 4 * * *` | prod      | PostHog → D1 aggregates (last 3 days), 15-day owner digest email; Business-trial and manual-plan reminders (5 days left) and expiry |

The digest is at-least-once (no idempotency in the email worker) and has no unsubscribe yet.

Locally, crons don't fire; hit `/__scheduled?cron=*+*+*+*+*` on a Wrangler started with `--test-scheduled`.

## Smoke test

```bash
curl --fail -s https://api.qmenut.app/health
```

```bash
curl -s -D - -o /dev/null https://TENANT_DOMAIN/
```

1. `/health` → `{"status":"ok"}`.
2. Admin: OTP arrives, sign-in works, branch and theme load.
3. Upload a logo, a category image, a dish image and two gallery photos. Bytes go straight to a presigned R2 URL; saved URLs are `https://media.qmenut.app/.../main.webp`.
4. Request the tenant home twice: `X-QMenut-Cache: MISS` then `HIT`. Change the theme and repeat: `MISS` again.
5. `robots.txt` points at the same host's `sitemap.xml`.

## Rollback

```bash
bun run --cwd apps/api wrangler deployments list --name qmenut-api
```

```bash
bun run --cwd apps/api wrangler rollback --name qmenut-api
```

Same for `qmenut-web`, `qmenut-admin`, `qmenut-landing`. A Worker rollback does **not** revert D1: fix schema with a new compensating migration. `ming-image-worker` rolls back from its own repo; keep its qmenut policy backward-compatible.
