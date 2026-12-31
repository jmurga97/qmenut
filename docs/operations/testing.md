# Testing

No CI. Unit tests: `bun run test` (`apps` and `packages`). Browser tests: Playwright in `e2e/`, against the real multi-Worker stack. Don't add tests unless asked (`AGENTS.md`).

Coverage matrix and test-writing rules (Spanish): [e2e/README.md](../../e2e/README.md).

## Setup (once)

```bash
bunx playwright install chromium
```

```bash
echo "127.0.0.1 tapas.localhost fine.localhost cafe.localhost her.localhost fast.localhost" | sudo tee -a /etc/hosts
```

The hosts entry is mandatory: one web build serves every tenant and tests only change `Host`.

## Run

```bash
bun run dev:kill
```

```bash
bun run test:e2e
```

```mermaid
flowchart LR
  reset["reset-local-state.sh<br/>wipe D1 + KV · migrate · seed SQL · seed 5 themes"] --> servers
  subgraph servers[Playwright webServer]
    api["API :8787<br/>always started"]
    admin["Admin :5174<br/>always started"]
    web["Web prod build :4011<br/>reused if running"]
  end
  servers --> run[projects run serially, 1 worker] --> cleanup[cleanup SQL<br/>even on failure]
```

Stop `bun run dev` first: API and admin ports must be free. Web persists into `apps/api/.wrangler/state`, so it sees the same KV.

The API and web `dev` scripts share `.wrangler-shared/dev-registry` so Wrangler and the Cloudflare Vite plugin
can connect their local service bindings. E2E uses its own `.wrangler-shared/e2e-registry` (set in
`playwright.config.ts`), so a stray `wrangler dev` named `qmenut-api` can't answer the E2E web Worker. A port
already in use still fails fast: stop that server.

## Projects

| Project            | Device          | Scope                                   |
| ------------------ | --------------- | --------------------------------------- |
| `setup`            | Desktop Chrome  | OTP sign-in → `.auth/admin.json`        |
| `admin`            | Desktop Chrome  | `tests/admin`                           |
| `web`              | Pixel 7         | `tests/web` (mobile)                    |
| `web-desktop`      | Desktop Chrome  | `desktop-*.spec.ts`                     |
| `cross`            | Desktop Chrome  | `tests/cross` (admin → public journeys) |
| `critical-webkit`  | iPhone 13       | `@critical` only                        |
| `critical-firefox` | Desktop Firefox | `@critical` only                        |

## Identities

Every provisioned account uses OTP `000000` while `DEV_FIXED_OTP=true` (local and E2E only; never production).

| Email                   | Role        |
| ----------------------- | ----------- |
| `e2e@test.local`        | Tapas owner |
| `admin.e2e@test.local`  | Tapas admin |
| `staff.e2e@test.local`  | Tapas staff |
| `owner.fine@test.local` | Fine owner  |

## Not covered

Real email delivery, Cloudflare `/cdn-cgi/image` edge transforms, and real Stripe payments. Locally, `SEND_EMAIL` writes emails to disk and logs them, `MEDIA_BUCKET` writes to local Wrangler R2 (served via `GET /media/*`), and ordering uses simulated payments (`ORDERING_FAKE_PAYMENTS=true`). For manual Stripe Connect verification, see [Stripe E2E testing](stripe-e2e-testing.md).
