# Club: paid memberships with a daily or monthly allowance

Status: planned 2026-12-11 (grill session), revised and built 2026-12-14 on `feature/club`. Builds on
Stripe Connect and the Connect webhook from pickup ordering ([Payments](../domains/payments.md)).
Spain only.

A restaurant offers one or more **club plans**: a guest pays a monthly fee on the restaurant's own
Stripe account and gets an allowance, such as one coffee a day or ten breakfasts a month. The
guest proves membership with a pass page reached through an emailed link
([ADR 0016](../adr/0016-club-membership-proved-by-an-emailed-pass-link.md)) and redeems at the
counter with the branch's venue code. Vocabulary: [CONTEXT.md › Club](../../CONTEXT.md#club).

## Revision 2026-12-14

Changes to the grilled plan, each removing code or an open risk:

| Was                                                         | Now                                                                                                                                                                                                     |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One Stripe Price per plan price, archived on change         | One Stripe Product per plan; Checkout passes `price_data` with that product. Editing the price changes it for new members only, with no Price bookkeeping.                                              |
| Stripe customer portal + `portal_configuration_id`          | Cancel and resume from the pass (`cancel_at_period_end`). A failed renewal links to the invoice's hosted page to pay with another card. No portal configuration on connected accounts (open risk gone). |
| Terms accepted with Checkout's `consent_collection`         | A required checkbox on `/club` before Checkout, plus the terms link in Checkout's `custom_text`. No terms URL needed in the restaurant's Stripe settings (open risk gone).                              |
| Duplicate membership: webhook cancels and refunds the newer | Checked before Checkout; the two-tab race is reported to Sentry and both rows show in the admin. The owner refunds from Stripe.                                                                         |
| Table `memberships`                                         | `club_memberships`, like the other `club_*` tables.                                                                                                                                                     |
| Day window from the branch time zone                        | `club_redemptions.local_day` in the restaurant's time zone, counted with an equality.                                                                                                                   |
| Membership state only from webhooks                         | The pass also re-reads the subscription from Stripe once its period has ended, so a missed renewal webhook heals itself.                                                                                |
| `claim` with any Checkout session id                        | Only sessions created in the last hour, so a shared return URL can't mint passes later.                                                                                                                 |
| New `CLUB_PASS_LIMITER`                                     | Reuses `ORDER_EMAIL_LIMITER` (guest emails) keyed `club:…`.                                                                                                                                             |
| Today's redemptions under `loyalty.manage`                  | Plans and members: `loyalty.manage`. Today's redemptions and undo: `loyalty.operate` (counter staff).                                                                                                   |

## Decisions

| Topic               | Decision                                                                                                                                                                                            |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Benefit             | One per plan: an item, a quantity, a window `day` or `month`. No mixed benefits, no rollover.                                                                                                       |
| Window              | `day` = the restaurant's local calendar day. `month` = the current billing period (`current_period_start` → `current_period_end`).                                                                  |
| Plans               | Several per restaurant. One active membership per email per restaurant; switching = cancel and join another.                                                                                        |
| Item                | Free-text label, optionally linked to a dish (same pattern as `loyalty_rewards.freeDishId`).                                                                                                        |
| Identity            | Emailed pass link, signed token, one device at a time (`tokenVersion`). No account, no OTP, not tied to the loyalty card. [ADR 0016](../adr/0016-club-membership-proved-by-an-emailed-pass-link.md) |
| Redemption          | Guest taps "Canjear" and types the venue code; counted at once. The pass shows a moving confirmation (time, item, animation) staff glance at. Staff undo from the admin.                            |
| Branches            | A membership is valid at every branch. Each redemption records the branch the venue code resolved to.                                                                                               |
| Payment             | Hosted Stripe Checkout, `mode: "subscription"`, direct charge on the connected account, no application fee.                                                                                         |
| Cancellation        | From the pass, effective at period end; the pass works until then and can resume. No automatic refunds; the restaurant refunds from its Stripe dashboard.                                           |
| Terms               | Accepted on `/club` before paying. One Qmenut template filled with the restaurant's legal details, reviewed once by a lawyer: immediate start, auto-renewal, how to cancel.                         |
| Access              | Per-restaurant switch Qmenut staff set in Lab, by agreement, independent of the plan. Also requires `restaurant_stripe_accounts.status = 'connected'`.                                              |
| Price change        | Edit the plan: new members pay the new price, existing members keep theirs.                                                                                                                         |
| Archived plan       | Hidden from the menu; current members keep it until they cancel.                                                                                                                                    |
| Club switched off   | No new members; existing passes keep working (Stripe keeps charging them). The owner cancels memberships in Stripe to end them.                                                                     |
| Stripe disconnected | Club page hidden, admin shows a warning. Memberships stay as last synced.                                                                                                                           |
| Stamps              | A club redemption earns no stamps. Purchases outside the allowance earn stamps as usual.                                                                                                            |
| Notifications       | None in v1.                                                                                                                                                                                         |
| Market              | Spain. Venezuela (no Stripe) would need the reported-payments flow; out of scope.                                                                                                                   |

## Data model

```mermaid
erDiagram
  restaurants ||--o{ club_plans : offers
  club_plans ||--o{ club_memberships : ""
  club_memberships ||--o{ club_redemptions : ""
  branches ||--o{ club_redemptions : "where"
```

| Table / column             | Key facts                                                                                                                                                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `restaurants.club_enabled` | Boolean, default false. Only Lab writes it.                                                                                                                                                                              |
| `club_plans`               | `restaurantId`, `name`, `description`, `itemLabel`, `dishId` (nullable, `set null`), `quantity` (1–10), `window` `day`/`month`, `priceAmount`, `currency`, `stripeProductId`, `archivedAt`.                              |
| `club_memberships`         | `restaurantId`, `planId`, `email`, `stripeSubscriptionId` (unique), `status` (mirrors Stripe), `cancelAtPeriodEnd`, `currentPeriodStart`, `currentPeriodEnd`, `tokenVersion`, timestamps. Index `(restaurantId, email)`. |
| `club_redemptions`         | `membershipId`, `restaurantId`, `branchId`, `localDay`, `createdAt`, `undoneAt`, `undoneBy`. Index `(membershipId, createdAt)`.                                                                                          |

Redeemable = `status = 'active'` (a membership cancelled at period end stays `active` until then).
The allowance check is race-safe like stamp requests: `INSERT … SELECT … WHERE (SELECT count(*) …
in the window, not undone) < quantity`.

## Flows

### Join

```mermaid
sequenceDiagram
  participant G as Guest
  participant W as Menu (/club)
  participant A as qmenut-api
  participant S as Stripe (connected account)
  participant E as Email worker
  G->>W: picks a plan, types email, accepts terms
  W->>A: club.checkout({ host, planId, email, locale })
  A->>A: club on · account connected · no active membership for email
  A->>S: checkout.sessions.create(mode subscription, price_data on the plan's product, metadata kind=club)
  G->>S: pays
  S-->>W: success_url /club/pase?session_id=…
  W->>A: club.claim({ host, sessionId })
  A->>S: retrieve session (complete, < 1 h old, same account)
  A->>A: insert membership by subscription id (or keep), sign pass token
  A-->>W: token → localStorage
  S->>A: checkout.session.completed (same insert, idempotent)
  A->>E: "Tu pase" with /club/pase#t=… (sent by whichever inserted)
```

### Pass

- Token: the HMAC helper in `apps/api/src/lib/loyalty/token.ts`, payload a union with
  `{ v: 1, t: "pass", mid, rid, tv }`. Valid while `tv === club_memberships.token_version`.
- The link carries the token in the fragment (`#t=`); the page stores it and drops it from the
  address bar.
- "¿Ya eres socio?": email → if an active membership exists, bump `tokenVersion` and email a new
  link. Same reply whether or not it exists. Rate-limited per email.
- The pass shows plan, member email (masked), what is left in the window, "Canjear", renewal or end
  date with cancel/resume, and a `past_due` banner linking to the unpaid invoice.

### Redeem

`club.redeem({ host, token, venueCode })` → `LOYALTY_CODE_LIMITER` (keyed by membership) →
`verifyVenueCode` → branch → status `active` → race-safe insert → returns the confirmation.
`CONFLICT` when the window is full.

### Stay in sync

`/webhooks/stripe-connect` lives in `modules/payments/connect-webhook.ts` and dispatches:

| Event                                        | Effect                                                                |
| -------------------------------------------- | --------------------------------------------------------------------- |
| `checkout.session.*` with `metadata.orderId` | Pickup order (unchanged).                                             |
| `checkout.session.completed`, `kind = club`  | Insert membership (join), email the pass.                             |
| `customer.subscription.updated` / `.deleted` | Status, `cancelAtPeriodEnd`, period start/end (renewals arrive here). |

Period dates are read from the subscription item on current Stripe API versions.

## API

| Router                                    | Procedures                                                                                          |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `club.*` (public, every call with `host`) | `plans`, `checkout`, `claim`, `pass`, `redeem`, `resendPass`, `setCancel`                           |
| `admin.club.*`                            | `loyalty.manage`: `plans`, `savePlan`, `archivePlan`, `members`. `loyalty.operate`: `today`, `undo` |
| `lab.club.*`                              | `enabled`, `setEnabled`                                                                             |

`publicFeatures.club` = enabled + connected + at least one active plan; shows the "Club" tab.

## UI

- **Web** (`apps/web/src/features/club/`): `/club` (plans, email, terms, join, "¿Ya eres socio?"),
  `/club/pase` (pass, redeem, confirmation), `/club/condiciones` (terms from legal details).
- **Admin** (`apps/admin/src/features/club/`): Fidelización › Club: plans (create, edit, archive),
  members, today's redemptions with undo. Warning when Stripe is not connected or the club is off.
- **Lab**: club switch next to the ordering switch.
- **Email** (`ming-email-worker`): `club-pass` template.

## Before production

- Lawyer review of the terms template (`/club/condiciones`).
- Stripe test-mode run: join, renewal (test clock), failed payment, cancel/resume, webhook events
  `customer.subscription.updated|deleted` enabled on the Connect endpoint.
- Deploy `ming-email-worker` with the `club-pass` template before the API.

## Accepted risks

- Sharing: a member can hand their phone to a friend. The window's allowance bounds it.
- Two tabs paying at once make two memberships; Sentry flags it and the owner refunds one.
- Card changes outside a failed renewal need the restaurant (no customer portal). Add the portal
  when members ask for it.
