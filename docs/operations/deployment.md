# Deployment

This repo is standalone for all product apps (`api`, `web`, `admin`), preflight checks, and production D1 migrations. Operational apps (`lab`, `referrals`, `landing`) and tenant onboarding scripts remain in the optional sibling `../qmenut-ops`.

> Deploying Qmenut into a **client's own Cloudflare account**? Follow [Standalone client deployment](standalone-deployment.md) for the complete single-account setup, brand/domain customization checklist, and first-tenant bootstrap.

> Run Wrangler as `bun run --cwd apps/<app> wrangler …`. It is installed only inside each app, pinned in its `package.json`. From the repo root, `bunx wrangler` can't find it, downloads `wrangler@latest` instead, and crashes (`Cannot find module 'blake3-wasm'`); its `--cwd` flag applies too late to help.

## One command

```bash
bun run deploy --production
```

```mermaid
flowchart LR
  plan[Changed apps<br/>since deployed/production tag] --> git[Git state<br/>clean main == origin/main] --> pre[Preflight<br/>scripts/check-deployment-config.ts] --> gen[Types + route trees<br/>wrangler types · tsr] --> lint[Lint] --> check[Type check] --> unit[Unit tests] --> build[Build changed apps once<br/>target env vars] --> e2e[E2E<br/>reuses web build · full]
  e2e --> mig[D1 migrations<br/>scripts/apply-db-migrations.ts]
  mig --> deploy[Deploy pre-built changed apps<br/>api · web · admin] --> tag[Move deployed/production tag to HEAD]
```

- This is the only way to ship: no Worker is connected to Workers Builds and there is no CI, so a push never deploys. Keep it that way: a push-triggered deploy skips lint, tests and D1 migrations.
- Wrangler configs keep only top-level local dev and `env.production` (no `development` Wrangler environment).
- Only apps whose code changed since the last successful deploy are deployed. The base is the local tag `deployed/production`, moved to `HEAD` on success. `apps/<app>/**` deploys that app; `packages/<pkg>/**` deploys the apps that depend on it; `docs/`, `e2e/`, hooks and lint config deploy nothing; any other root file (`bun.lock`, `scripts/deploy.ts`, `tsconfig.json`…) deploys everything. No tag (first run, other machine) → everything. Nothing changed → exits before the tests.
- `--plan` prints which apps would deploy and exits. `--all` deploys everything.

### Git flow

- Small fixes and admin tweaks: commit on `develop`; bigger features on a `feat/*` branch.
- Release: merge `develop` into `main`, push, `bun run deploy --production`.
- Production deploys only from a clean `main` equal to `origin/main`, and runs the full E2E suite (~8 min).
- Git hooks: `pre-commit` lints, `pre-push` type-checks.
- Production migrations are auto-confirmed (`--production` is the acknowledgement). `--allow-data-loss` and `--auto-rollback` are forwarded to `scripts/apply-db-migrations.ts`. `--skip-e2e` skips the Playwright step (unit tests still run).
- `VITE_API_BASE_URL` for `apps/admin` is read from `env.production.vars.BETTER_AUTH_URL` in `apps/api/wrangler.jsonc`. Each changed app is compiled once before E2E and D1 migrations; `deploy` only uploads the pre-built `dist/` artifacts.

## Production Workers

| Worker | Name / Domain                       |
| ------ | ----------------------------------- |
| API    | `qmenut-api` · `api.qmenut.app`     |
| Web    | `qmenut-web` · each tenant domain   |
| Admin  | `qmenut-admin` · `admin.qmenut.app` |
| D1     | `qmenut-db`                         |
| R2     | `qmenut-media` · `media.qmenut.app` |

- Top-level Wrangler config = local dev. Named environments **do not inherit** vars, D1, KV, R2, services, queues, rate limits or observability, so `env.production` repeats them and pins `name` (otherwise you get `qmenut-api-production` and broken bindings).
- Resource IDs live in `apps/*/wrangler.jsonc`. The `TENANT_THEME` `id` must be identical in api and web (checked by `scripts/check-deployment-config.ts`).
- Rate limiters need no provisioning: namespaces `1001–1008`.

## Prerequisites

- Your domain active as a Cloudflare zone; `bun run --cwd apps/api wrangler login` on the target account.
- **Cloudflare Image Transformations** enabled on the zone hosting `MEDIA_PUBLIC_URL` (e.g. `media.qmenut.app`) so `/cdn-cgi/image` serves resized WebP/AVIF variants.
- Cloudflare Email Sending enabled for `info.qmenut.app`: the API sends from `noreply@info.qmenut.app` (`send_email` binding).
- Optional same-account Worker: `ming-exchange-rate-worker` (for USD→VES rate sync).
- Stripe account, optional DeepL key. Menu events go to Workers Analytics Engine; errors go to Workers Logs and Issues.

## First-time provisioning

```bash
bun run --cwd apps/api wrangler d1 create qmenut-db
bun run --cwd apps/api wrangler kv namespace create TENANT_THEME
bun run --cwd apps/api wrangler r2 bucket create qmenut-media
bun run --cwd apps/api wrangler queues create qmenut-notifications
bun run --cwd apps/api wrangler queues create qmenut-notifications-dlq
```

Copy the returned IDs into `apps/api/wrangler.jsonc` (D1, KV) and `apps/web/wrangler.jsonc` (KV). Leave the shared local `preview_id` unchanged. Attach `qmenut-media` to `media.qmenut.app` (or your own `MEDIA_PUBLIC_URL` domain) as a public R2 custom domain and enable Image Transformations on that zone. Details: [Image uploads](image-uploads.md).

## Secrets (API only)

```bash
bun run --cwd apps/api wrangler secret put <NAME> --env production
```

| Secret                                                   | Notes                                                                                                                     |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`, `LOYALTY_TOKEN_SECRET`             | Long random values. Required to boot.                                                                                     |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`             | Live Stripe credentials for platform billing (`/webhooks/stripe`). Required to boot.                                      |
| `STRIPE_CONNECT_WEBHOOK_SECRET`                          | Optional. Signing secret for connected-account events (`/webhooks/stripe-connect`: online pickup orders and Club).        |
| `STRIPE_COUPON_FOUNDER`                                  | Optional. Founder coupon for Business checkout (Spain); without it Checkout charges list price.                           |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Optional. Staff Web Push (all three required; inbox still works without them). Rotating the pair kills every push device. |
| `GOOGLE_PLACES_API_KEY`                                  | Optional. Address autocomplete and Google reviews.                                                                        |
| `DEEPL_API_KEY`                                          | Optional; automatic translations degrade without it (manual editing still works).                                         |
| `TURNSTILE_SECRET_KEY`                                   | Optional. Self-serve sign-up (`/empezar`). Without it every sign-up is refused; the rest of the API works.                |

Generate a VAPID pair:

```bash
bun -e 'const k=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign"]);const b=(u)=>Buffer.from(u).toString("base64url");console.log("VAPID_PUBLIC_KEY="+b(new Uint8Array(await crypto.subtle.exportKey("raw",k.publicKey))));console.log("VAPID_PRIVATE_KEY="+(await crypto.subtle.exportKey("jwk",k.privateKey)).d)'
```

`VAPID_SUBJECT` is a contact URL such as `mailto:soporte@qmenut.app`.

> Never set `DEV_FIXED_OTP` in production. `create-auth.ts` ignores it there and the preflight rejects it.

## Build-time variables

Compiled into bundles; changing one means rebuild + redeploy.

| App     | Variables                                                                                                                                                                                                                             |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web     | **Never** `VITE_API_BASE_URL` (browser uses same-origin `/trpc`). Indexing (`ALLOW_INDEXING`), template preview (`TEMPLATE_PREVIEW`), and theme-preview parent origin are resolved at runtime so one build serves E2E and production. |
| Admin   | `VITE_API_BASE_URL`, `VITE_DEV_FIXED_OTP` (dev only).                                                                                                                                                                                 |
| Landing | `PUBLIC_API_URL`, `PUBLIC_TURNSTILE_SITE_KEY` (production site key in `../qmenut-ops/scripts/deploy.ts`; the landing deploy refuses an empty one).                                                                                    |

Errors: the API logs handled ones with `captureException` (`apps/api/src/lib/observability.ts`); Workers Issues also records uncaught exceptions and 5xx responses of `api` and `web` in production. Details last 7 days. Alerts come from an Issues automation created in the Cloudflare dashboard. Browser errors are not reported.

### Web Worker quirk

`apps/web/vite.config.ts` emits one environment-agnostic bundle plus flat Wrangler deploy configs (`dist/server/wrangler.local.json` and `dist/server/wrangler.production.json`, in addition to `wrangler.json` from `CLOUDFLARE_ENV`). That lets one build run in E2E and deploy to `qmenut-web`:

```bash
VITE_API_BASE_URL='' VITE_ADMIN_ORIGIN='' bun run --cwd apps/web build
```

```bash
bun run --cwd apps/web wrangler deploy --config dist/server/wrangler.production.json
```

Do not pass `--env` to the deploy. The explicit empty `VITE_API_BASE_URL` and `VITE_ADMIN_ORIGIN` override a local `apps/web/.env`.

The Astro landing (in `../qmenut-ops/apps/landing`) uses the same build-time environment selection. Its generated config is
`../qmenut-ops/apps/landing/dist/server/wrangler.json`:

```bash
CLOUDFLARE_ENV=production bun run --cwd ../qmenut-ops/apps/landing build
bun run --cwd ../qmenut-ops/apps/landing wrangler deploy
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
| `qmenut.app`, `www.qmenut.app` | `qmenut-landing`                                               |
| `media.qmenut.app`             | R2 `qmenut-media` (not a Worker)                               |
| each `branches.customDomain`   | `qmenut-web` → Settings › Domains & Routes › Add custom domain |

- Admin and API must share the `qmenut.app` registrable domain (same-site cookies). Moving them apart needs `cookieMode: "cross-site"` in `apps/api/src/auth/create-auth.ts`.
- Tenant DNS must be on Cloudflare (or Cloudflare for SaaS). The attached hostname must equal `branches.customDomain` after normalization.

## Self-serve sign-ups (`*.qmenut.app`)

Workers **Custom Domains do not accept wildcards** (the Domains tab refuses `*`), and a zone allows at most 100 of them. Sign-ups use a wildcard **route** instead, set once in the dashboard (not in `wrangler.jsonc`: a deploy would sync routes and could drop the tenant custom domains attached by hand).

1. DNS › Add record: `AAAA` `*` → `100::`, **Proxied**.
2. Workers & Pages › `qmenut-web` › Domains & Routes › Add route: `*.qmenut.app/*`, zone `qmenut.app`.
3. Routes win over Custom Domains on the same host, so every other `qmenut.app` host needs a route with **Worker: None** (zone qmenut.app › Workers Routes › Add route): `api.qmenut.app/*`, `admin.qmenut.app/*`, `lab.qmenut.app/*`, `referidos.qmenut.app/*`, `media.qmenut.app/*`, `www.qmenut.app/*`, `*.dev.qmenut.app/*`. The most specific route wins, and a route with no Worker falls through to the Custom Domain (or R2) behind it. Add one for every new non-tenant subdomain.
4. Check: `curl https://api.qmenut.app/health` → `{"status":"ok"}`, admin and lab load, a `media.qmenut.app` image loads, and `https://<any-new-slug>.qmenut.app` answers from `qmenut-web` (404 until it exists).
5. Turnstile › Add widget for `qmenut.app` and `www.qmenut.app` (managed). Site key → `PUBLIC_TURNSTILE_SITE_KEY` in `../qmenut-ops/scripts/deploy.ts`; secret → `TURNSTILE_SECRET_KEY`.
6. Stripe (Spain only; Venezuela pays the team): coupon `amount_off` 16 EUR, `duration: repeating`, 12 months, applies to the Business product → `STRIPE_COUPON_FOUNDER`.

The landing's showcase frames the demo tenants (`<slug>.dev.qmenut.app`), each attached to `qmenut-web` as a custom domain (excluded from indexing, analytics, and owner digests).

## New tenant

With `../qmenut-ops`:

```bash
bun run --cwd ../qmenut-ops tenant:create -- --file tenants/CUSTOMER.tenant.json --remote --env production
```

Writes KV, then D1, verifies both, and prints the custom-domain step. Intake checklist: [Restaurant intake](onboarding-intake.md). Without `../qmenut-ops` (standalone client deployment), see [Standalone client deployment › Step 6](standalone-deployment.md#step-6-bootstrap-the-first-restaurant-without-qmenut-ops).

## Lab access (Cloudflare Access)

Lab has no login of its own:

1. Zero Trust › Access › Applications › Self-hosted: `lab.qmenut.app`, login method **One-time PIN**, policy _Allow_ for the staff emails.
2. Copy the team domain (`<team>.cloudflareaccess.com`) and the application **AUD tag** into `ACCESS_TEAM_DOMAIN` and `ACCESS_LAB_AUD` in `apps/api/wrangler.jsonc` (`env.production.vars`).
3. Set `LAB_STAFF_EMAILS` (comma-separated) in the same block. The API checks the Access JWT signature, audience and expiry, then this allowlist; an empty value or a missing Access setting keeps Lab closed.

Locally the API's `dev` script passes `LAB_DEV_STAFF_EMAIL=lab@qmenut.local`, which the top-level `LAB_STAFF_EMAILS` allows. It is ignored when `NODE_ENV` is production.

## Stripe

1. Configure the Business recurring price in `STRIPE_PRICE_BUSINESS`, the only paid price.
2. Platform billing webhook: `https://api.qmenut.app/webhooks/stripe` (**Your account**) with `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_failed`. Signing secret → `STRIPE_WEBHOOK_SECRET`. Redeploy the API after changing price IDs.
3. Enable Connect (Connect → Get started), complete the platform profile and branding; without it `admin.payments.connect` fails. Connect uses `STRIPE_SECRET_KEY` (see [Payments](../domains/payments.md)).
4. Connected-accounts webhook (for online pickup payments and Club): `https://api.qmenut.app/webhooks/stripe-connect` (**Events on Connected accounts**) with `checkout.session.completed`, `checkout.session.expired`, `account.updated`, `account.application.deauthorized`, `customer.subscription.updated`, `customer.subscription.deleted`. Signing secret → `STRIPE_CONNECT_WEBHOOK_SECRET`.
5. Enable subscription cancellations in the Stripe Customer Portal and set them to take effect at the end of the billing period.

`sync-subscription-state.ts` ignores unknown prices and subscriptions without `restaurantId`/`branchId` metadata.

## Crons

| Schedule     | Env  | Job                                                                                                                                          |
| ------------ | ---- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `* * * * *`  | prod | Notification maintenance, reservation reminders, ordering expiry                                                                             |
| `45 4 * * *` | prod | Analytics Engine → D1 aggregates (last 3 days), 15-day owner digest email; Business-trial and manual-plan reminders (5 days left) and expiry |

The digest tracks per-recipient leases in `digest_deliveries` (at-least-once delivery with retries) and has no unsubscribe yet. Keep `"45 4 * * *"` verbatim if editing `wrangler.jsonc` (`apps/api/src/index.ts` dispatches on that exact string).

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
3. Upload a logo, a category image, a dish image and two gallery photos. Bytes go through `qmenut-api` to R2; saved URLs are `https://media.qmenut.app/qmenut/...` and public menu `<img srcset>` uses `/cdn-cgi/image/...`.
4. Request the tenant home twice: `X-QMenut-Cache: MISS` then `HIT`. Change the theme and repeat: `MISS` again.
5. `robots.txt` points at the same host's `sitemap.xml`.

## Rollback

```bash
bun run --cwd apps/api wrangler deployments list --name qmenut-api
```

```bash
bun run --cwd apps/api wrangler rollback --name qmenut-api
```

Same for `qmenut-web`, `qmenut-admin`. A Worker rollback does **not** revert D1: fix schema with a new compensating migration.
