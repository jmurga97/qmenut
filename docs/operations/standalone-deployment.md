# Standalone client deployment

Complete reference for deploying Qmenut as a self-contained solution into a client's own
Cloudflare account. Everything runs on three Cloudflare Workers (`api`, `web`, `admin`) and
native Cloudflare primitives—no `../qmenut-ops` repo, no external image/email/messaging
workers, no PostHog, and no Sentry.

## Architecture (single Cloudflare account)

```mermaid
flowchart LR
  diner([Diner]) -->|tenant custom domain| web
  owner([Owner / staff]) --> admin

  subgraph cf[Client Cloudflare Account]
    web["apps/web<br/>qmenut-web<br/>SSR · edge cache · Host → tenant"]
    admin["apps/admin<br/>qmenut-admin<br/>static SPA"]
    api["apps/api<br/>qmenut-api<br/>tRPC · auth · webhooks · uploads · crons · queue"]

    d1[(D1<br/>qmenut-db)]
    kv[(KV<br/>TENANT_THEME)]
    r2[(R2<br/>qmenut-media)]
    q[[Queue<br/>NOTIFICATIONS_QUEUE + DLQ]]
    ae[(Analytics Engine<br/>qmenut_events)]
    mail[Cloudflare Email Service<br/>SEND_EMAIL]
    obs[Workers Observability<br/>Logs + Issues]
  end

  web -->|API_WORKER binding| api
  web -. reads .-> kv
  web -->|MENU_EVENTS| ae
  admin -->|HTTPS + session cookie| api
  api -->|only writer| kv
  api --> d1
  api --> r2
  api --> q
  api -->|ANALYTICS_SQL| ae
  api -->|SEND_EMAIL| mail
  api -.-> obs
  web -.-> obs
  diner -.->|"/cdn-cgi/image/*"| r2
```

### Included vs optional capabilities

| Capability              | Built into the 3 Workers | External service / optional dependency                                            |
| ----------------------- | :----------------------: | --------------------------------------------------------------------------------- |
| Public menu + SSR + PWA |            ✓             | None (Cloudflare zone DNS / Custom Domains)                                       |
| Owner admin panel       |            ✓             | None                                                                              |
| Email OTP & guest email |            ✓             | Cloudflare Email Service (`SEND_EMAIL`)                                           |
| Image uploads & sizing  |            ✓             | R2 + Cloudflare Image Transformations (`/cdn-cgi/image`)                          |
| Menu & pickup analytics |            ✓             | Workers Analytics Engine (`MENU_EVENTS` + `ANALYTICS_SQL`)                        |
| Error tracking & logs   |            ✓             | Cloudflare Workers Observability (Logs + Issues + source maps)                    |
| Staff inbox & Web Push  |            ✓             | Cloudflare Queues (`NOTIFICATIONS_QUEUE`); optional VAPID keys for Web Push       |
| Loyalty & Reservations  |            ✓             | None (email reminders via `SEND_EMAIL`)                                           |
| SaaS billing            |            ✓             | Stripe account (required by `envSchema`; see [Secrets & vars](#secrets-and-vars)) |
| Ordering & Club         |            ✓             | Stripe Connect (`STRIPE_CONNECT_WEBHOOK_SECRET`) for online card payments         |
| Automatic translations  |            —             | Optional DeepL API key (`DEEPL_API_KEY`); manual translations work without        |
| Maps & Google reviews   |            —             | Optional Google Places API (New) key (`GOOGLE_PLACES_API_KEY`)                    |
| Self-serve sign-ups     |            —             | Optional Cloudflare Turnstile (`TURNSTILE_SECRET_KEY`) + wildcard route           |
| Venezuela BCV reference |            —             | Optional same-account Worker `ming-exchange-rate-worker` (remove if unused)       |
| Staff ops / Referrals   |            —             | Optional `../qmenut-ops` (`lab`, `referrals`, `landing`) + Cloudflare Access      |

## Prerequisites

1. **Cloudflare account** on the Workers Paid plan (required for Queues, Analytics Engine,
   and production D1/R2 usage) with the client's platform domain (referred to below as
   `<DOMAIN>`, e.g. `menu.clientbrand.com` or `clientbrand.app`) active as a Cloudflare zone.
2. **Cloudflare Email Service** enabled on `<DOMAIN>` (or a dedicated mail subdomain such as
   `info.<DOMAIN>`), with SPF/DKIM/DMARC verified for the chosen sender address (e.g.
   `noreply@info.<DOMAIN>`).
3. **Cloudflare Image Transformations** enabled on the zone hosting the media custom domain
   (e.g. `media.<DOMAIN>`) so `/cdn-cgi/image/...` serves resized WebP/AVIF variants.
4. **Local toolchain**: Bun `1.5.0` (`bun install`), and Wrangler authenticated against the
   client's Cloudflare account:

   ```bash
   bun run --cwd apps/api wrangler login
   ```

   Always invoke Wrangler through `bun run --cwd apps/<app> wrangler …`, never `bunx wrangler`
   from the repo root.

## Step 1: Provision Cloudflare resources

Run once against the client's Cloudflare account:

```bash
bun run --cwd apps/api wrangler d1 create qmenut-db
bun run --cwd apps/api wrangler kv namespace create TENANT_THEME
bun run --cwd apps/api wrangler r2 bucket create qmenut-media
bun run --cwd apps/api wrangler queues create qmenut-notifications
bun run --cwd apps/api wrangler queues create qmenut-notifications-dlq
```

Notes:

- **Analytics Engine (`qmenut_events`)** and **Rate Limiters (namespaces `1001–1008`)** need no
  manual creation—Wrangler provisions them from `wrangler.jsonc` on deploy.
- **R2 public domain**: in the Cloudflare dashboard, open R2 › `qmenut-media` › Settings ›
  Public Access › Custom Domains and attach `media.<DOMAIN>`. Confirm **Image
  Transformations** is enabled on `<DOMAIN>`'s zone.
- If you rename the notification queues, keep the prefix `qmenut-notifications` or update the
  consumer check `batch.queue.startsWith("qmenut-notifications")` in `apps/api/src/index.ts`.
- If you rename the Analytics Engine dataset from `qmenut_events`, update both
  `apps/web/wrangler.jsonc` (`analytics_engine_datasets[].dataset`) and the SQL query in
  `apps/api/src/modules/analytics/roll-up-analytics.ts` (`FROM events.analyticsEngine.<dataset>`).
- Keep the daily cron expression `"45 4 * * *"` unchanged unless you also update the literal
  check `controller.cron === "45 4 * * *"` in `apps/api/src/index.ts`.

## Step 2: Update Wrangler configs

Top-level config in each `wrangler.jsonc` is local dev only. Named environments (`env.production`)
do **not** inherit bindings, vars, queues, rate limits, or observability, so edit the
`env.production` block in each file and keep `name` pinned:

1. **`apps/api/wrangler.jsonc` (`env.production`)**:
   - `routes[0].pattern`: `api.<DOMAIN>` (`custom_domain: true`).
   - `d1_databases[0].database_id`: ID returned by `wrangler d1 create`.
   - `kv_namespaces[0].id`: ID returned by `wrangler kv namespace create`.
   - `r2_buckets[0].bucket_name`: `qmenut-media` (or the bucket name you created).
   - `send_email[0].allowed_sender_addresses`: `["noreply@info.<DOMAIN>"]` (must exactly match
     `FROM.email` in `apps/api/src/lib/email/email.ts`).
   - **`services` (`EXCHANGE_RATE_WORKER`)**: **remove** the `services` block from both top-level
     and `env.production` unless the client also deploys `ming-exchange-rate-worker` in the same
     Cloudflare account. `EXCHANGE_RATE_WORKER` is optional in `envSchema`, and leaving an
     unprovisioned service binding breaks `wrangler deploy`.
   - `vars`:
     - `ALLOWED_ORIGINS`: `https://admin.<DOMAIN>` (plus any marketing site origin that calls
       `signup.*` or `stands.*`).
     - `BETTER_AUTH_URL`: `https://api.<DOMAIN>`
     - `ADMIN_APP_URL`: `https://admin.<DOMAIN>`
     - `MEDIA_PUBLIC_URL`: `https://media.<DOMAIN>`
     - `TRIAL_HOST_SUFFIX`: `.<DOMAIN>` (must start with `.`)
     - `REFERRALS_APP_URL`: `https://referidos.<DOMAIN>` (or `https://admin.<DOMAIN>` if
       referrals are unused—`envSchema` requires a valid URL)
     - `STRIPE_PRICE_BUSINESS`: the client's live Stripe Business recurring price ID (or a
       non-placeholder string if SaaS billing is unused; see below)
     - `NODE_ENV`: `"production"`
     - `DEV_FIXED_OTP`: `"false"`
     - `REFERRAL_DELIVERY`: `"live"` (or `"simulate"` if referrals are unused)
     - `ACCESS_TEAM_DOMAIN`, `ACCESS_LAB_AUD`, `LAB_STAFF_EMAILS`: clear or omit to keep `lab.*`
       closed (or configure Cloudflare Access if deploying Lab).
2. **`apps/web/wrangler.jsonc` (`env.production`)**:
   - `kv_namespaces[0].id`: **must match** `apps/api/wrangler.jsonc`'s `TENANT_THEME` ID
     (enforced by `scripts/check-deployment-config.ts`). Leave top-level `preview_id` identical in
     both files for local dev.
   - `services[0].service`: matches the API Worker name (`qmenut-api`).
   - `analytics_engine_datasets[0]`: `{ "binding": "MENU_EVENTS", "dataset": "qmenut_events" }`.
3. **`apps/admin/wrangler.jsonc` (`env.production`)**:
   - Attach `admin.<DOMAIN>` as a Custom Domain on `qmenut-admin` in Cloudflare dashboard (Workers
     & Pages › `qmenut-admin` › Settings › Domains & Routes › Add custom domain).

### Cookie domain rule (Admin ↔ API)

`admin.<DOMAIN>` and `api.<DOMAIN>` **must share the same registrable domain** (`<DOMAIN>`) so
Better Auth session cookies work in `same-site` mode. If they sit on different registrable
domains, pass `cookieMode: "cross-site"` to `createEmailOtpAuth` in
`apps/api/src/auth/create-auth.ts`.

## Step 3: Customize hardcoded brand & domain defaults

Several files ship with Qmenut defaults that are not read from environment variables. Review and
update them before deploying for a standalone client:

| Area                      | File(s)                                                                                                                                                 | What is hardcoded & what to change                                                                                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Email sender & footer     | `apps/api/src/lib/email/email.ts`                                                                                                                       | `FROM` (`noreply@info.qmenut.app`, `"QMenut"`) must match `send_email[].allowed_sender_addresses` in `apps/api/wrangler.jsonc`; update default `footer`.                            |
| Email copy                | `apps/api/src/lib/email/account-emails.ts`, `guest-emails.ts`, `apps/api/src/modules/analytics/digest/digest-email.ts`                                  | Brand name `"QMenut"` in subjects, eyebrows, and footers. Note: `account-emails.ts` and `digest-email.ts` are Spanish-only (`digest-email.ts` formats currency as `EUR` / `es-ES`). |
| Legal operator identity   | `apps/web/src/features/legal/legal-content.ts`, `apps/web/src/features/legal/content/*.md`                                                              | `LEGAL_OPERATOR` (`murga.ing`, `proyectos@murga.ing`, tax ID, address) and legal/privacy markdown templates. Replace with the client's legal entity.                                |
| Internal support accounts | `packages/permissions/src/index.ts`                                                                                                                     | `INTERNAL_SUPPORT_ACCOUNTS` lists operator emails granted hidden `admin` + `users.manage`/`billing.manage` rights. Replace with the client's support emails or `[]`.                |
| Signup team alert inbox   | `apps/api/src/modules/signup/signup.router.ts`                                                                                                          | `SIGNUP_ALERT_TO` receives an email for each self-serve sign-up. Update to the client's ops inbox.                                                                                  |
| Theme preview origin      | `apps/web/src/shared/hooks/use-theme-preview.ts`                                                                                                        | Falls back to `"https://admin.qmenut.app"` when `VITE_ADMIN_ORIGIN` is empty (`scripts/deploy.ts` clears `VITE_ADMIN_ORIGIN`). Update to `https://admin.<DOMAIN>`.                  |
| Public footer & club copy | `apps/web/src/shared/components/public-route-layout/public-route-layout.tsx`, `apps/web/src/features/club/club.tsx`                                     | `"Powered by qmenut.app"` link and Club platform disclaimer—replace for the client's brand (respecting the AGPL-3.0 license terms in `README.md`).                                  |
| Admin shell & HTML title  | `apps/admin/index.html`, `apps/admin/src/app/shell/admin-sidebar.tsx`, `apps/admin/public/manifest.webmanifest`, `apps/admin/public/sw.js`              | Page title `"QMenut Admin"`, sidebar eyebrow `"QMenut"`, PWA manifest name/icons, and push fallback title.                                                                          |
| Demo host exclusion       | `apps/web/src/lib/env.ts`, `apps/api/src/modules/analytics/digest/digest-deliveries.ts`                                                                 | Excludes `*.dev.qmenut.app` from indexing, Analytics Engine writes, and owner digests. Update suffix if the client uses demo subdomains.                                            |
| Showcase iframe origins   | `apps/web/src/features/showcase/showcase-provider.tsx`                                                                                                  | Allowed parent origins (`qmenut.app`, `www.qmenut.app`, `landing.dev.qmenut.app`) for embedded menu showcases.                                                                      |
| Onboarding & stands URLs  | `apps/admin/src/features/onboarding/onboarding-page.tsx`, `packages/db/src/domain/onboarding-intake.ts`, `apps/api/src/modules/stands/stands.router.ts` | Hardcodes `.qmenut.app` for intake subdomain previews/assignment and `qmenut.app/s/` redirect guard.                                                                                |
| Admin sales WhatsApp URLs | `apps/admin/src/features/billing/pages/billing-page.tsx`, `apps/admin/src/features/club/club-page.tsx`, `apps/admin/src/features/ordering/settings.tsx` | Hardcoded `wa.me` links for requesting manual Business activation (VE), Ordering, or Club access. Update to the client's support number or remove.                                  |
| R2 prefix & legacy media  | `apps/api/src/modules/admin-images/media-url.ts`, `packages/db/src/domain/image-transforms.ts`                                                          | R2 keys use prefix `qmenut/...` (cosmetic); `MEDIA_PUBLIC_URL` is allowed for `/cdn-cgi/image` automatically (`LEGACY_MEDIA_ORIGIN` can stay or be updated).                        |

### Country-specific rules

Only `ESP` and `VEN` are wired into self-serve signup, legal templates, and ordering. Stripe
Connect onboarding (`STRIPE_COUNTRIES` in `apps/api/src/modules/payments/connect-stripe-account.ts`),
online pickup card payments (`apps/api/src/modules/ordering/settings.ts`), and Club memberships
(`apps/api/src/modules/club/club.ts`) are currently gated to `ESP`. Extend those maps if deploying
for a client in another Stripe-supported country.

## Step 4: Secrets and vars

Source of truth: `apps/api/src/config/env/schema.ts`. Set secrets on the production API Worker:

```bash
bun run --cwd apps/api wrangler secret put <NAME> --env production
```

### Required secrets (API will not boot without them)

| Secret                  | Purpose & notes                                                                                                                                                                                          |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`    | Long random string (`openssl rand -base64 32`) signing admin sessions.                                                                                                                                   |
| `LOYALTY_TOKEN_SECRET`  | Long random string (`openssl rand -base64 32`) signing loyalty cards, venue codes, order tokens, and club passes.                                                                                        |
| `STRIPE_SECRET_KEY`     | Live Stripe secret key (`sk_live_…`). Required by `envSchema` even if SaaS billing is unused—for a single-tenant client without Stripe, set a dummy non-empty string and avoid opening Billing checkout. |
| `STRIPE_WEBHOOK_SECRET` | Signing secret (`whsec_…`) for `POST https://api.<DOMAIN>/webhooks/stripe`. Same placeholder note applies if Stripe billing is not used.                                                                 |

### Optional secrets (feature stays off or degrades cleanly when omitted)

| Secret                                                   | Feature enabled when set                                                                                                                                     |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `STRIPE_CONNECT_WEBHOOK_SECRET`                          | Online card payments for pickup ordering and Club subscriptions (`POST https://api.<DOMAIN>/webhooks/stripe-connect`, Connected accounts).                   |
| `STRIPE_COUPON_FOUNDER`                                  | Automatic founder discount coupon during Business Stripe Checkout.                                                                                           |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Staff Web Push notifications (all three required; admin inbox works without them). Generate via the snippet in [Deployment](deployment.md#secrets-api-only). |
| `GOOGLE_PLACES_API_KEY`                                  | Admin address autocomplete + Place Details and public Google reviews. Restrict to **Places API (New)** in Google Cloud Console.                              |
| `DEEPL_API_KEY`                                          | Automatic menu translation (uses `DEEPL_API_URL`, default `https://api-free.deepl.com`). Manual translation editing works without it.                        |
| `TURNSTILE_SECRET_KEY`                                   | Public self-serve sign-ups (`signup.*`). Omitting it refuses all sign-up calls while the rest of the API runs normally.                                      |

## Step 5: Deploy and run D1 migrations

The deploy orchestrator (`scripts/deploy.ts`) runs preflight checks, type generation, lint,
type-check, unit tests, single-pass builds, E2E, safe D1 migrations with Time Travel bookmarks,
and Wrangler deploys for `api`, `web`, and `admin`:

```bash
bun run deploy --production --all
```

For a first deployment to a brand-new Cloudflare account (or when E2E is run separately), you
can also verify preflight + apply migrations + deploy step by step:

```bash
bun scripts/check-deployment-config.ts
bun run db:migrate:production -- --confirm-production
bun run deploy --production --all --skip-e2e
```

Note: `scripts/deploy.ts` requires a clean `main` branch equal to `origin/main` and reads
`VITE_API_BASE_URL` for `apps/admin` directly from `env.production.vars.BETTER_AUTH_URL` in
`apps/api/wrangler.jsonc`.

## Step 6: Bootstrap the first restaurant (without `../qmenut-ops`)

Because admin sign-up is disabled (`disableSignUp: true`), the first owner account, restaurant,
branch, and `TENANT_THEME` KV record must be inserted once.

1. **Create the D1 records** (replace the placeholder values, IDs, and domain; use
   `plan_code = 'business'` to unlock all features immediately):

   ```sql
   INSERT INTO users (id, name, email, email_verified, created_at, updated_at)
   VALUES ('user_owner_1', 'Owner Name', 'owner@restaurant.com', 1, unixepoch() * 1000, unixepoch() * 1000);

   INSERT INTO restaurants (
     id, name, country_code, default_language_code, source_currency, timezone
   ) VALUES (
     'rest_1', 'Restaurant Name', 'ESP', 'es', 'EUR', 'Europe/Madrid'
   );

   INSERT INTO restaurant_users (id, restaurant_id, user_id, role_code)
   VALUES ('ru_1', 'rest_1', 'user_owner_1', 'owner');

   INSERT INTO restaurant_languages (restaurant_id, language_code)
   VALUES ('rest_1', 'es');

   INSERT INTO branches (
     id, restaurant_id, name, custom_domain, plan_code, is_active
   ) VALUES (
     'branch_1', 'rest_1', 'Main Branch', 'menu.restaurant.com', 'business', 1
   );

   -- Non-expiring manual Business plan (no Stripe required):
   INSERT INTO branch_subscriptions (
     id, branch_id, plan_code, status, current_period_end, created_at, updated_at
   ) VALUES (
     'sub_1', 'branch_1', 'business', 'active', NULL, unixepoch() * 1000, unixepoch() * 1000
   );
   ```

   Apply to remote production D1:

   ```bash
   bun run --cwd apps/api wrangler d1 execute DB --remote --env production --file /path/to/bootstrap.sql
   ```

   (For Venezuela, use `country_code = 'VEN'`, `source_currency = 'USD'`,
   `timezone = 'America/Caracas'`.)

2. **Seed the branch theme in `TENANT_THEME` KV** (the key MUST be the normalized lowercase
   `custom_domain`):

   ```bash
   bun run --cwd apps/api wrangler kv key put "menu.restaurant.com" \
     '{"template":"her","primary":"#1a1a1a","secondary":"#b45309","plan":"business"}' \
     --binding TENANT_THEME --env production --remote
   ```

3. **Attach the restaurant's custom domain to `qmenut-web`**:
   - Ensure the restaurant's domain is on a Cloudflare zone (or configured via Cloudflare for
     SaaS).
   - Cloudflare Dashboard › Workers & Pages › `qmenut-web` › Settings › Domains & Routes › **Add
     › Custom domain**: `menu.restaurant.com`.
   - Wait 1–2 minutes for SSL issuance.

4. **(Optional) Enable Ordering or Club per branch/restaurant**:
   - Pickup ordering access: insert a row in `branch_ordering_settings` with `access_granted = 1`
     (or toggle from Lab if deployed).
   - Club membership (`ESP` only): `UPDATE restaurants SET club_enabled = 1 WHERE id = 'rest_1';`.

## Step 7: Configure observability alerts & webhooks

1. **Cloudflare Workers Observability (replaces Sentry)**:
   - Both `qmenut-api` and `qmenut-web` ship with `upload_source_maps: true` and production
     `observability: { enabled: true, redact_query_string: true, issues: { enabled: true } }`.
   - `captureException` (`apps/api/src/lib/observability.ts`) logs handled errors with source
     maps (stripping query parameter PII on `DrizzleQueryError`), and Workers Issues
     automatically captures uncaught exceptions and 5xx responses (7-day detail retention).
   - In the Cloudflare Dashboard › Workers & Pages › Observability › **Issues**, create an alert
     automation (email or webhook) for `qmenut-api` and `qmenut-web`.
2. **Stripe webhooks** (only if using Stripe billing or Connect):
   - Platform billing (`Your account`): `POST https://api.<DOMAIN>/webhooks/stripe` →
     `checkout.session.completed`, `customer.subscription.updated`,
     `customer.subscription.deleted`, `invoice.payment_failed`.
   - Restaurant payouts (`Events on Connected accounts`):
     `POST https://api.<DOMAIN>/webhooks/stripe-connect` → `checkout.session.completed`,
     `checkout.session.expired`, `account.updated`, `account.application.deauthorized`,
     `customer.subscription.updated`, `customer.subscription.deleted`.

## Step 8: Production verification checklist

```bash
curl --fail -s https://api.<DOMAIN>/health
curl -s -D - -o /dev/null https://menu.restaurant.com/
```

- [ ] `GET https://api.<DOMAIN>/health` returns `{"status":"ok"}`.
- [ ] Opening `https://admin.<DOMAIN>` sends an OTP email via Cloudflare Email Service and signs
      in successfully.
- [ ] Uploading a branch logo and a dish photo succeeds via `PUT /api/images/upload/:uploadId`,
      writes to R2 (`https://media.<DOMAIN>/qmenut/...`), and renders responsive
      `/cdn-cgi/image/...` URLs on the public menu and `/favicon.ico`.
- [ ] Requesting `https://menu.restaurant.com/` twice returns `X-QMenut-Cache: MISS` then `HIT`;
      saving a theme or menu edit rotates `menuVersion` and returns `MISS` again.
- [ ] Opening the public menu posts `204` to `POST /menu-events` (verify data points appear in
      Cloudflare Analytics Engine dataset `qmenut_events`, and after the `45 4 * * *` UTC cron,
      counters appear in D1 `analytics_daily`).
- [ ] `robots.txt` advertises `https://menu.restaurant.com/sitemap.xml` (no `noindex` header).
- [ ] Workers Observability Issues shows zero unexpected errors on `qmenut-api` and `qmenut-web`.
