# Pickup 3: online payment, testable on the development Worker

Status: planned 2026-11-27. Release 1. Needs [plan 0](0-order-model.md) and [plan 1](1-public-ui.md). Spain
only: Venezuela has no Stripe ([Venezuela payments](venezuela-payments.md)). Decision:
[ADR 0012](../../adr/0012-online-pickup-payments-through-hosted-stripe-checkout.md).

Goal: a guest on a dev tenant host pays a pickup order with a Stripe test card, staff accept it in
the dev admin, the charge is captured on the restaurant's test connected account, and every
other ending (reject, expiry, guest cancel, staff cancel) leaves the card hold released or refunded.

## Money flow

```mermaid
sequenceDiagram
  participant G as Guest
  participant W as qmenut-web
  participant A as qmenut-api
  participant S as Stripe (restaurant's account)
  participant K as Staff
  G->>A: ordering.place(online)
  A->>A: order awaiting_payment
  A->>S: checkout.sessions.create (capture_method manual) {stripeAccount}
  A-->>G: checkoutUrl
  G->>S: pays on checkout.stripe.com
  S-->>A: checkout.session.completed (Connect webhook)
  A->>S: retrieve PaymentIntent → requires_capture
  A->>A: received + notification + email
  S-->>G: back to /pedido/$token
  alt accepted
    K->>A: accept → paymentIntents.capture
  else rejected / expired / guest cancel
    A->>S: paymentIntents.cancel (hold released)
  else staff cancel after acceptance
    A->>S: refunds.create (full)
  end
```

## Backend

- `apps/api/src/modules/ordering/stripe-checkout.ts`: replaces the simulated `checkoutUrl` when
  `paymentOption = online`. Checkout Session in `payment` mode on the connected account
  (`{ stripeAccount }`, idempotency key `order-checkout:<orderId>`):
  - `line_items` from the order lines (`price_data`, name with choices, unit price, quantity), so
    Stripe's receipt is itemized; currency from the order.
  - `payment_intent_data: { capture_method: "manual", metadata: { orderId } }`, `metadata.orderId`.
  - `customer_email` from the contact; `locale` from the order.
  - `success_url` = order link, `cancel_url` = `/pedido` (cart kept), `expires_at` = now + 30 min
    (Stripe's minimum).
  - Stores `stripe_checkout_session_id`.
- `place` refuses `online` unless the restaurant's account is `connected` (checked live, not from
  the cached payload).
- Connect webhook `POST /webhooks/stripe-connect` in `apps/api/src/index.ts`, verified with
  `STRIPE_CONNECT_WEBHOOK_SECRET`, as sketched in [Payments](../../domains/payments.md):
  - `checkout.session.completed`: find the order by metadata and `event.account`; retrieve the
    PaymentIntent and require `requires_capture`; store its id; `awaiting_payment → received`
    (conditional update, so a retried event is a no-op); then notification + email.
  - `checkout.session.expired`: delete the `awaiting_payment` order.
  - `account.updated`, `account.application.deauthorized`: keep `restaurant_stripe_accounts.status`
    current; remove the sync-on-read in `get-payments-account.ts`.
  - Answer 2xx for unknown events; mismatched `event.account` is logged and ignored.
- Transitions (plan 0's staff procedures call these, idempotency keys `<action>:<orderId>`):
  - accept → `paymentIntents.capture`; on failure (hold gone) the order is cancelled and the
    guest emailed, and staff see "El pago ya no es válido".
  - reject, expire, guest cancel → `paymentIntents.cancel`.
  - staff cancel after capture → `refunds.create({ payment_intent })`, `refunded_at` set from the
    response.
  - Stripe errors never leave the order half-moved: call Stripe first, then the conditional update;
    a lost update is repaired by the retried webhook or by staff retrying the same idempotent call.
- Jobs: the awaiting-payment sweep becomes a fallback for missed `expired` events (older than 35 min).
- Env schema: `STRIPE_CONNECT_WEBHOOK_SECRET` (required where ordering runs).
- Remove `ORDERING_FAKE_PAYMENTS` from the development Worker (keep it for local E2E only).

## Development environment setup (Cloudflare `--env development`)

1. Stripe test mode: Connect enabled ([Deployment › Stripe](../../operations/deployment.md#stripe) step 4).
2. Dev admin: connect a test account for the seeded Spanish restaurant from Billing (Stripe's
   test onboarding accepts its test data) until it shows `connected`.
3. Test-mode webhook endpoint "listening to events on Connected accounts" at the dev API's
   `/webhooks/stripe-connect` with the five events above; its secret:
   `bun run --cwd apps/api wrangler secret put STRIPE_CONNECT_WEBHOOK_SECRET --env development`.
4. Lab (dev): grant ordering access to the branch; admin: enable, tick "online".
5. Deploy: `bun run deploy --development`.
6. Locally: `stripe listen --forward-connect-to localhost:8787/webhooks/stripe-connect`.

Add steps 3 and 6 to [Deployment](../../operations/deployment.md) and update [Payments](../../domains/payments.md)
(status, webhook, flow) when this lands.

## Test matrix (dev Worker, test cards)

| Case                                | Card / action               | Expect                                                                     |
| ----------------------------------- | --------------------------- | -------------------------------------------------------------------------- |
| Pay, accept, ready, collected       | `4242 4242 4242 4242`       | Captured once; Stripe dashboard shows the charge on the connected account. |
| 3-D Secure                          | `4000 0025 0000 3155`       | Challenge, then same as above.                                             |
| Declined                            | `4000 0000 0000 9995`       | Stays on Checkout; no order reaches staff.                                 |
| Abandon Checkout                    | close tab                   | Order deleted after expiry; never in inbox.                                |
| Reject / let expire / guest cancels | —                           | PaymentIntent `canceled`, no charge, no fee.                               |
| Staff cancel after acceptance       | —                           | Full refund; `refunded_at` set; guest email.                               |
| Webhook replay                      | resend event from dashboard | No duplicate order, email or notification.                                 |
| Account disconnected                | revoke in Stripe            | `online` hidden; `place(online)` refused.                                  |

## Go-live (end of release 1)

Production differs from the development setup only in mode and keys:

1. Stripe live mode: Connect enabled, the platform profile and branding complete (they show on
   every restaurant's onboarding and Checkout).
2. Live webhook endpoint listening to connected accounts at the production API's
   `/webhooks/stripe-connect`, same five events;
   `bun run --cwd apps/api wrangler secret put STRIPE_CONNECT_WEBHOOK_SECRET --env production`.
3. `ORDERING_FAKE_PAYMENTS` absent from every deployed Worker; `place(online)` must fail closed when
   the secret or account is missing.
4. First restaurant: owner connects Stripe from Billing in live mode until `connected`; Lab grants
   ordering access; owner enables pickup with online payment.
5. Smoke test with a real card on that restaurant: order → accept → captured; second order →
   reject → hold released; refund the first from the inbox.

## Verification

`bun run check`, `bun run lint`, `bun run build`; the matrix above on the dev Worker; E2E stays on
the simulated page (no Stripe network calls in CI).

## Limitations

- Partial refunds, disputes and payouts live in the restaurant's Stripe dashboard.
- Card holds last about 7 days, so same-day pickup is safe; scheduling further ahead would need
  capture at checkout instead.
- The PostHog → D1 sync runs only in production, so the funnel stays empty on dev.
