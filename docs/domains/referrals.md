# Referrals

QMenut pays a USD reward for every restaurant someone introduces that buys QMenut Business annually. Participants use the public **Referrals** app; staff review and pay from **Lab**.

## Flow

```mermaid
sequenceDiagram
  participant S as Staff (Lab)
  participant A as qmenut-api
  participant P as Participant (Referrals)
  P->>A: referrals.join → emailed verify link
  P->>A: referrals.exchange → session cookie
  S->>A: lab.referrals.approve (restaurant + qualifying payment)
  S->>A: lab.payouts.markPaid (VES amount, rate, reference)
```

## Rules

| Rule                                                                         | Where                                                   |
| ---------------------------------------------------------------------------- | ------------------------------------------------------- |
| Every participant joins at $50 and keeps that reward                         | `PUBLIC_REWARD_CENTS`, `upsertParticipant`              |
| Qualifying purchase: Business paid annually, $468 minimum                    | `approveInput`, `lab.router.ts`                         |
| One approved reward per restaurant                                           | partial unique index `ux_referrals_approved_restaurant` |
| A reward is paid once                                                        | `markPaid` updates only `payout_status = 'unpaid'`      |
| States: received → in progress → approved, or rejected; payout unpaid → paid | `referrals.status`, `referrals.payout_status`           |

## Data model

`packages/db/src/schema/referrals.ts`. Money is integer cents (VES too); the exchange rate is a decimal string.

```mermaid
erDiagram
  referral_participants ||--o{ referrals : introduces
  referral_participants ||--o{ referral_tokens : "links + sessions"
  restaurants ||--o{ referrals : "linked on approval"
```

`referral_audit` records every staff and participant action.

The Instantly email campaigns were removed on 2026-12-30. Their tables (`referral_campaigns`, `referral_batches`, `referral_recipients`, `referral_leads`, `referral_email_events`) stay in the schema, empty and unused.

## Backend

- `lab.*` (`labProcedure`): Cloudflare Access JWT (signature, `aud`, `exp`) plus the `LAB_STAFF_EMAILS` allowlist. Restaurant memberships grant nothing. See [Lab access](../operations/deployment.md#lab-access-cloudflare-access).
- `referrals.*`: public offer, join, access-link request and exchange; `participantProcedure` for `me`, `submit`, `savePayout`, `signOut`.
- Participant links: 32 random bytes in the URL fragment, SHA-256 stored, single use (`used_at` set atomically), verify 24 h, access 1 h. The page exchanges a link only on a tap, because email scanners open links. Sessions are an HttpOnly cookie on the referrals host for 30 days.
- `REFERRAL_DELIVERY=simulate` (local, dev): access links are printed to the API log. Live, the API emails them (`referralAccessEmail`).

## Frontend (`../qmenut-ops`)

| App                                                                | Routes                                                                                 |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| `../qmenut-ops/apps/lab` (`lab.qmenut.app`, port 5175)             | `/` overview · `/referrals`, `/referrals/$id` · `/payouts` · `/announcements`          |
| `../qmenut-ops/apps/referrals` (`referidos.qmenut.app`, port 5176) | `/` public offer · `/acceso` link exchange and request · `/mis-referidos` private page |

Both are Vite SPAs whose Worker serves the assets and proxies `/trpc` to the API through a service binding (Vite's proxy locally), so no API origin or CORS is involved.

Lab `/referrals` also lists the verified participants.

## Local run

```bash
bun run --cwd apps/api db:migrate:local
bun run --cwd apps/api dev
bun run --cwd ../qmenut-ops/apps/lab dev
bun run --cwd ../qmenut-ops/apps/referrals dev
```

Lab opens as `lab@qmenut.local`. Verify and access links appear in the API log as `[referrals] simulated email`.

## Limitations

- Duplicate warnings match normalized restaurant name or contact phone; staff decide.
- Restaurant search for linking is a substring match on the raw name.
