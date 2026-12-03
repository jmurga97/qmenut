# Pickup 0: order model and backend

Status: planned 2026-11-27. First of five pickup plans; the others build on it.

| Plan                                        | Scope                                                                     |
| ------------------------------------------- | ------------------------------------------------------------------------- |
| **0 (this)**                                | Schema, public and staff procedures, lifecycle, emails, rate limits.      |
| [1 Public UI](1-public-ui.md)               | Cart in every template, checkout, simulated payment, order status page.   |
| [2 Admin](2-admin.md)                       | Order inbox, ordering settings, buyers, analytics and funnel, Lab access. |
| [3 Stripe in development](3-stripe-dev.md)  | Checkout, authorize then capture, Connect webhook, refunds.               |
| [Venezuela payments](venezuela-payments.md) | Limitations and options for the next grill.                               |

Pickup only. Delivery, riders and fleet are out of every plan.

## Decisions

Vocabulary is in [CONTEXT.md › Ordering](../../../CONTEXT.md#ordering).

| Topic            | Decision                                                                                                                                                   |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Payment options  | Per branch: online, at pickup, or both. Pay-at-pickup orders arrive unpaid. [ADR 0009](../../adr/0009-pickup-orders-can-be-paid-at-pickup.md)              |
| Pickup time      | As soon as possible (now + prep time) or a later time today, 15-minute steps, inside opening hours. No slot capacity.                                      |
| Paused ordering  | Staff switch, plus an automatic pause after two consecutive expired orders.                                                                                |
| Acceptance       | Staff accept or reject. Unanswered for 10 minutes → expired. [ADR 0010](../../adr/0010-unanswered-pickup-orders-expire.md)                                 |
| Guest identity   | Name, phone, email. No account, no OTP; order link is the key. Rate-limited. [ADR 0011](../../adr/0011-pickup-orders-need-no-guest-account.md)             |
| Guest emails     | Received (with order link), ready, rejected, expired, cancelled by staff, pickup time moved.                                                               |
| Orderable dishes | Dishes the menu shows now, outside categories closed to pickup, and available at the pickup time.                                                          |
| Prices           | Effective prices (promotions included) when the order is sent; each order line is a copy.                                                                  |
| Cancellation     | Guest until accepted (from the order link). Staff any time; online orders are refunded in full.                                                            |
| Ordering access  | Per-branch switch only Qmenut staff set (Lab), agreed with the restaurant, independent of the plan.                                                        |
| Buyers           | Derived from orders, per restaurant, grouped by email. Not written to `customers`; `customer_visits.source = 'order'` stays unused.                        |
| Online payment   | Hosted Stripe Checkout, authorize then capture on acceptance (plan 3). [ADR 0012](../../adr/0012-online-pickup-payments-through-hosted-stripe-checkout.md) |

## Lifecycle

```mermaid
stateDiagram-v2
  [*] --> awaiting_payment: placed, online
  [*] --> received: placed, at pickup
  awaiting_payment --> received: card authorized (plan 3)
  awaiting_payment --> [*]: Checkout expired (row deleted)
  received --> accepted: staff (may move pickup time)
  received --> rejected: staff
  received --> expired: 10 min unanswered
  received --> cancelled: guest
  accepted --> ready: staff
  accepted --> cancelled: staff (refund if paid)
  ready --> collected: staff
  ready --> not_collected: staff
  ready --> cancelled: staff (refund if paid)
```

`awaiting_payment` orders are invisible to staff and to analytics. The 10-minute timer starts on
`received`. Two `expired` in a row (no accept or reject between them) pause the branch.

## Data model (`packages/db/src/schema/ordering.ts`, exported from the barrel)

`branch_ordering_settings`, one row per branch, created by the Lab access switch:

| Column                          | Notes                                                                                                       |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `branch_id` PK, `restaurant_id` | FK, cascade.                                                                                                |
| `access_granted`                | Ordering access. Only Lab writes it.                                                                        |
| `is_enabled`                    | The restaurant's own on/off. Ordering is live when both are true.                                           |
| `pay_online`, `pay_at_pickup`   | At least one true (check). `pay_online` needs a `connected` Stripe account at write time and at place time. |
| `prep_minutes`                  | Default 20, 5–120.                                                                                          |
| `paused_at`, `paused_by`        | `paused_by` ∈ `staff`, `auto`. Null = not paused.                                                           |
| `consecutive_expired`           | Reset to 0 on accept or reject.                                                                             |

`categories.closed_for_pickup` boolean, default false (one migration column).

`pickup_orders`:

| Column                                                                  | Notes                                                                                 |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `id`, `restaurant_id`, `branch_id`                                      | Composite FK to branches like `customer_visits`.                                      |
| `number`                                                                | Short counter number, per branch per local day, from 1. Shown big to guest and staff. |
| `status`                                                                | Lifecycle above; SQL check.                                                           |
| `payment_option`                                                        | `online` · `at_pickup`.                                                               |
| `paid_at`                                                               | Online: capture time. At pickup: when staff mark it paid (on `collected`).            |
| `contact_name`, `contact_phone`, `contact_email`                        | Email lowercased. Phone free text, validated loosely (E.164 after normalizing).       |
| `note`                                                                  | Optional, ≤ 200 chars (allergies, "sin cebolla").                                     |
| `pickup_at`, `is_asap`                                                  | Epoch ms; moved by staff on acceptance.                                               |
| `currency`, `total`                                                     | Source currency, integer cents.                                                       |
| `ves_rate`                                                              | Restaurant-selected display rate at send time, when VES display is on. Display only.  |
| `locale`                                                                | Guest language for emails.                                                            |
| `token_hash`                                                            | SHA-256 of the order-link token. The token itself is never stored.                    |
| `stripe_checkout_session_id`, `stripe_payment_intent_id`, `refunded_at` | Plan 3.                                                                               |
| `expires_at`                                                            | `received` + 10 min.                                                                  |
| `accepted_at`, `ready_at`, `closed_at`, `cancelled_by`                  | `cancelled_by` ∈ `guest`, `staff`.                                                    |
| `created_at`, `updated_at`                                              |                                                                                       |

Indexes: `(branch_id, status, created_at)`, `(restaurant_id, contact_email)`, unique `token_hash`,
unique `(branch_id, local_day, number)` (store `local_day` as `YYYY-MM-DD`).

`pickup_order_lines`: `order_id` FK cascade, `dish_id` (set null on delete), `name`, `choices_json`
(`[{ group, option, priceDelta }]` and extras, names copied in the guest's language), `quantity`,
`unit_price`, `line_total`, `position`.

## Contract (`packages/db/src/models/ordering.ts` or the API's shared zod module, imported by web)

```ts
placeOrderInput = z.object({
  host: z.string(),
  lines: z
    .array(
      z.object({
        dishId: z.string(),
        optionIds: z.array(z.string()), // variant options
        extraIds: z.array(z.string()),
        quantity: z.number().int().min(1).max(20),
      }),
    )
    .min(1)
    .max(30),
  pickup: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("asap") }),
    z.object({ kind: z.literal("at"), at: z.number().int() }),
  ]),
  contact: z.object({
    name: z.string().trim().min(1).max(80),
    phone: z.string().min(6).max(24),
    email: z.string().email(),
  }),
  note: z.string().max(200).optional(),
  paymentOption: z.enum(["online", "at_pickup"]),
  expectedTotal: z.number().int(), // what the guest saw; mismatch → PRICE_CHANGED
  locale: z.string(),
});
// → { token, status, checkoutUrl? }   checkoutUrl only for online (plan 3; plan 1 gets the simulated page)

orderView = {
  number,
  status,
  paymentOption,
  paid,
  pickupAt,
  isAsap,
  lines,
  total,
  currency,
  vesRate,
  branch: { name, address, phone },
  canCancel,
};
```

## Backend

New module `apps/api/src/modules/ordering/` (public) and `admin-ordering/` (staff), following
`reservations/` and `admin-reservations/`.

Public router `ordering.*` (no auth, carries `host`):

- `status({ host })`: live state the cached menu can't carry: `open`, `paused`, `earliestPickupAt`,
  `pickupTimes` (today's selectable times), `paymentOptions`. Not edge-cached.
- `place(input)`: rate limit → branch live (access, enabled, not paused, open at pickup time) →
  recompute every line from D1 (dish active and visible now, category not closed to pickup, dish
  and category available at `pickup_at`, required groups and min/max, effective price) →
  `expectedTotal` check → insert order + lines + number in one `db.batch` → emails/notification.
  Returns the token once.
- `get({ token })`, `cancel({ token })` (only while `received`).

Staff router `admin.ordering.*` (`tenantProcedure` + `assertBranchAccess`):

- `ordering.operate` (owner, admin, staff): `list({ branchId, filter: "active" | "done", day })`,
  `accept({ id, pickupAt? })`, `reject({ id })`, `markReady`, `markCollected`, `markNotCollected`,
  `cancel({ id })`, `setPaused({ branchId, paused })`.
- `ordering.manage` (owner, admin): `settings({ branchId })`, `saveSettings`, `setCategoryPickup`.
- Every transition is a conditional `UPDATE … WHERE status = <expected>`; zero rows → `CONFLICT`
  (second staff answer, or expiry won the race).

Lab: `lab.ordering.setAccess({ branchId, granted })` creates the settings row on first grant.

Jobs (`ordering-jobs.ts`, added to the minute cron in `apps/api/src/index.ts`):

- Expire `received` orders past `expires_at`, email the guest, mark the notification handled
  `expired`, bump `consecutive_expired`; at 2 set `paused_by = 'auto'` and emit `ordering.paused`.
- Delete `awaiting_payment` orders older than Checkout's expiry (plan 3).
- Reads expire lazily too, like stamp requests.

Rate limits (new `ORDER_LIMITER` binding in every `wrangler.jsonc` env, 60 s period): 5 per IP,
3 per email per branch; plus at most 3 open orders per email per branch (D1 count). Over → `TOO_MANY_REQUESTS`.

Emails: through `email-worker` like `reservation-messages.ts` (`never throws`). Templates
`order-received`, `order-ready`, `order-rejected`, `order-expired`, `order-cancelled`,
`order-time-changed` must be created in ming-email-worker first (external setup).

Notifications (`notifications/events.ts`): `order.received` (actionable until answered, push `each`),
`order.cancelled` (guest cancelled, `each`), `ordering.paused` (auto pause, `each`). Handling
outcomes reuse `accepted`, `expired`, `cancelled` and add `rejected`. Admin texts are plan 2.

Public payload: `publicFeatures.ordering = { enabled, closedCategoryIds }` from `publicData`. Lab and
settings writes bump `menuVersion:{host}` so the edge cache picks it up; pause and opening state
come from `ordering.status`, never the cached payload.

Permissions: add `ordering.operate` and `ordering.manage` to `packages/permissions`; no plan feature
key (access is the settings row).

## Steps

1. Schema + `bun run db:generate -- --name pickup_orders`, repositories in
   `packages/db/src/repositories/ordering.repository.ts`.
2. Pickup-time helper next to `@qmenut/db/domain/local-time`: today's selectable times from
   `branch_schedules`, prep time and now, in the branch time zone. Unit check for overnight hours
   and the 15-minute rounding.
3. Line pricing: reuse the public-menu price/promotion code (`createBestPromotionMap`) instead of a
   second price calculation.
4. Public and staff routers, Lab procedure, permissions.
5. Jobs, emails, notifications, rate limiter.
6. Seed one dev branch (`fine.localhost`) with access and both payment options.

## Verification

`bun run check`, `bun run lint`, `bun run build`. Price recomputation and the pickup-time helper get
one runnable check each (money path). Manual: place an order through tRPC, accept, let one expire,
see the auto pause after two.

## Limitations

- Only what the menu shows now can be ordered: at 11:00 a lunch-only category is not in the payload,
  so it can't be ordered for 13:30. Add schedule-aware ordering when a restaurant asks.
- No auto-accept mode, no per-branch timeout, no partial refunds, no order editing by staff.
- On Basic, non-owner members lose admin access, so only the owner can run the inbox.
