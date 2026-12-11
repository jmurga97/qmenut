# Club: paid memberships with a daily or monthly allowance

Status: planned 2026-12-11 (grill session). Builds on Stripe Connect and the Connect webhook from
the pickup ordering work (`codex/pickup-ordering`, [Payments](../domains/payments.md),
[ordering plan 3](pickup/3-stripe-dev.md)). Spain only.

A restaurant offers one or more **club plans**: a guest pays a monthly fee on the restaurant's own
Stripe account and gets an allowance, such as one coffee a day or ten breakfasts a month. The
guest proves membership with a pass page reached through an emailed link
([ADR 0016](../adr/0016-club-membership-proved-by-an-emailed-pass-link.md)) and redeems at the
counter with the branch's venue code. Vocabulary: [CONTEXT.md › Club](../../CONTEXT.md#club).

## Decisions

| Topic               | Decision                                                                                                                                                                                            |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Benefit             | One per plan: an item, a quantity, a window `day` or `month`. No mixed benefits, no rollover.                                                                                                       |
| Window              | `day` = the branch's local calendar day. `month` = the current billing period (`current_period_start` → `current_period_end`).                                                                      |
| Plans               | Several per restaurant. One active membership per email per restaurant; switching = cancel and join another. No in-portal plan changes.                                                             |
| Item                | Free-text label, optionally linked to a dish (same pattern as `loyalty_rewards.freeDishId`).                                                                                                        |
| Identity            | Emailed pass link, signed token, one device at a time (`tokenVersion`). No account, no OTP, not tied to the loyalty card. [ADR 0016](../adr/0016-club-membership-proved-by-an-emailed-pass-link.md) |
| Redemption          | Guest taps "Canjear" and types the venue code; counted at once. The pass shows a moving confirmation (time, item, animation) staff glance at. Staff undo from the admin.                            |
| Branches            | A membership is valid at every branch. Each redemption records the branch the venue code resolved to.                                                                                               |
| Payment             | Hosted Stripe Checkout, `mode: "subscription"`, direct charge on the connected account, no application fee.                                                                                         |
| Cancellation        | Any time from the pass through the Stripe customer portal; effective at period end, the pass works until then. No automatic refunds; the restaurant refunds from its Stripe dashboard.              |
| Terms               | Accepted at Checkout. One Qmenut template filled with the restaurant's legal details, reviewed once by a lawyer: immediate start, auto-renewal, how to cancel.                                      |
| Access              | Per-restaurant switch Qmenut staff set in Lab, by agreement, independent of the plan. Also requires `restaurant_stripe_accounts.status = 'connected'`.                                              |
| Price change        | New Stripe Price; existing members keep theirs. The old Price is archived.                                                                                                                          |
| Archived plan       | Hidden from the menu; current members keep it until they cancel.                                                                                                                                    |
| Club switched off   | No new members; existing passes keep working (Stripe keeps charging them). The owner cancels memberships in Stripe to end them.                                                                     |
| Stripe disconnected | 403 from Stripe → club page hidden, admin shows a warning. Memberships stay as last synced.                                                                                                         |
| Stamps              | A club redemption earns no stamps. Purchases outside the allowance earn stamps as usual.                                                                                                            |
| Notifications       | None in v1 (no dependency on `feat/notifications`).                                                                                                                                                 |
| Market              | Spain. Venezuela (no Stripe) would need the reported-payments flow; out of scope.                                                                                                                   |

## Data model

```mermaid
erDiagram
  restaurants ||--o{ club_plans : offers
  club_plans ||--o{ memberships : ""
  memberships ||--o{ club_redemptions : ""
  branches ||--o{ club_redemptions : "where"
```

| Table / column                                       | Key facts                                                                                                                                                                                                                                            |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `restaurants.club_enabled`                           | Boolean, default false. Only Lab writes it.                                                                                                                                                                                                          |
| `club_plans`                                         | `restaurantId`, `name`, `description`, `itemLabel`, `dishId` (nullable, `set null`), `quantity` (1–10), `window` `day`/`month`, `priceAmount`, `currency`, `stripeProductId`, `stripePriceId`, `isActive`, `archivedAt`.                             |
| `memberships`                                        | `restaurantId`, `planId`, `email`, `stripeCustomerId`, `stripeSubscriptionId` (unique), `status` (mirrors Stripe), `cancelAtPeriodEnd`, `currentPeriodStart`, `currentPeriodEnd`, `tokenVersion`, timestamps. Index `(restaurantId, email, status)`. |
| `club_redemptions`                                   | `membershipId`, `restaurantId`, `branchId`, `createdAt`, `undoneAt`, `undoneBy`. Index `(membershipId, createdAt)`.                                                                                                                                  |
| `restaurant_stripe_accounts.portal_configuration_id` | Customer-portal configuration on the connected account (cancel at period end, update card, invoices), created once with the first plan.                                                                                                              |

Redeemable = `status = 'active'` (a membership cancelled at period end stays `active` until then).
The allowance check is race-safe like stamp requests: `INSERT … SELECT … WHERE (SELECT count(*) …
in the window, not undone) < quantity`.

Change the schema through `bun run db:generate -- --name club`; adding a column to `restaurants` is
an `ALTER TABLE ADD COLUMN`, no rebuild.

## Flows

### Join

```mermaid
sequenceDiagram
  participant G as Guest
  participant W as Menu (/club)
  participant A as qmenut-api
  participant S as Stripe (connected account)
  participant E as Email worker
  G->>W: picks a plan, types email
  W->>A: club.checkout({ host, planId, email })
  A->>A: club on · account connected · no active membership for email
  A->>S: checkout.sessions.create(mode subscription, customer_email, metadata kind=membership)
  G->>S: pays, accepts terms
  S-->>W: success_url /club/pase?session_id=…
  W->>A: club.claim({ host, sessionId })
  A->>S: retrieve session (complete, same account)
  A->>A: upsert membership by subscription id, sign pass token
  A-->>W: token → localStorage
  S->>A: checkout.session.completed (same upsert, idempotent)
  A->>E: "Tu pase" with /club/pase#t=…
```

- The email is asked on our page first so a second membership is refused before payment. If a
  duplicate still slips through (two tabs), the webhook cancels the newer subscription and
  refunds its first invoice.
- `claim` and the webhook share one idempotent upsert keyed by `stripeSubscriptionId`; the email
  is sent once (on insert).

### Pass

- Token: the HMAC helper in `apps/api/src/lib/loyalty/token.ts`, payload extended to a union with
  `{ v: 1, t: "pass", mid, rid, tv }`. Valid while `tv === memberships.tokenVersion`. Signed with
  `LOYALTY_TOKEN_SECRET`.
- The link carries the token in the fragment (`#t=`); the page stores it and calls
  `history.replaceState` to drop it from the address bar.
- "¿Ya eres socio?": email → if an active membership exists, bump `tokenVersion` and email a new
  link. Same reply whether or not it exists. Rate-limited per IP and per email (new
  `CLUB_PASS_LIMITER`).
- The pass shows restaurant, plan, member email (masked), what is left in the window, "Canjear",
  "Gestionar suscripción" (Stripe portal), and a `past_due` banner when payment failed.

### Redeem

`club.redeem({ host, token, venueCode })` → `LOYALTY_CODE_LIMITER` (keyed by membership) →
`verifyVenueCode` → branch → status `active` → race-safe insert → returns the confirmation.
`CONFLICT` "Ya has usado tu café de hoy" when the window is full.

### Stay in sync

The Connect webhook moves from `modules/ordering/stripe-checkout.ts` to `modules/payments` and
dispatches on `metadata.kind` (`order` | `membership`):

| Event                           | Effect                                                                |
| ------------------------------- | --------------------------------------------------------------------- |
| `checkout.session.completed`    | Upsert membership (join).                                             |
| `customer.subscription.updated` | Status, `cancelAtPeriodEnd`, period start/end (renewals arrive here). |
| `customer.subscription.deleted` | Status `canceled`.                                                    |

Period dates are read from the subscription item on current Stripe API versions.

## API

| Router                                       | Procedures                                                                                                                     |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `club.*` (public, every call with `host`)    | `plans`, `checkout`, `claim`, `pass`, `redeem`, `resendPass`, `portal`                                                         |
| `admin.club.*` (permission `loyalty.manage`) | `plans`, `savePlan`, `archivePlan`, `members`, `redemptions` (today, per branch), `undoRedemption`, `summary` (active members) |
| `lab.*`                                      | `setClubEnabled`                                                                                                               |

`publicFeatures.club` = enabled + connected + at least one active plan; shows the "Club" entry on
the menu.

## UI

- **Web** (`apps/web/src/features/club/`): `/club` (plans, email, join, "¿Ya eres socio?"),
  `/club/pase` (pass, redeem, confirmation), `/club/condiciones` (terms from legal details).
  Strings in all locales. One Lit component for the confirmation screen if the templates need it.
- **Admin** (`apps/admin/src/features/club/`): Fidelidad › Club: plans (create, edit price =
  new Price, archive), members (email, plan, status, renews/ends), today's redemptions with undo,
  active-member count. Warning card when Stripe is not connected.
- **Lab**: club switch on the restaurant page.

## Order of work

1. Schema + migration, token union, webhook move and dispatch, `club.*` and `admin.club.*`.
2. Public pages in the templates, pass, redeem confirmation.
3. Admin Club page, Lab switch.
4. Emails in `ming-email-worker` (pass, resend), terms template, legal review, Stripe test-mode run.

## Open risks

- Checkout's terms checkbox (`consent_collection.terms_of_service`) needs a terms URL on the
  connected account's Stripe settings. Verify in test mode whether the platform can set it;
  otherwise show the terms link in `custom_text` above the pay button.
- Customer-portal configuration on Accounts v2 connected accounts: confirm it can be created with
  the platform key and `stripeAccount`.
- Sharing: a member can hand their phone to a friend. The daily cap bounds it; accepted.
