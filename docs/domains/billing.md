# Billing

Basic is free without a card or an expiry date, and self-serve sign-up lands on it. Business uses one subscription per branch; a free Basic branch can try it once for 14 days from Billing, without a card. See [Plan features](../sales/plan-features.md).

```mermaid
sequenceDiagram
  participant O as Owner (admin)
  participant A as qmenut-api
  participant S as Stripe
  O->>A: billing.checkout(branch, plan) / changePlan
  A->>S: Business Checkout / Portal cancellation
  O->>S: pays / confirms change
  S->>A: POST /webhooks/stripe
  A->>A: syncSubscriptionState → branch_subscriptions + branches.plan_code
  A->>A: bump content version (pages refresh)
```

## Entitlements

- `branches.plan_code` is the effective plan; every check reads it. A canceled subscription falls back to `basic`.
- `PLAN_FEATURES` in `packages/permissions` lists Business-only keys; Basic has none.
- Branch features follow the branch's plan. **Restaurant features** (`languages`, `loyalty`, `analytics`, `users`) are on if **any** branch has them.
- API gates: `requireFeature` / `hasPlanFeature` (`apps/api/src/lib/billing/entitlement.ts`), `featureProcedure(feature)` for restaurant-wide routers.
- On Basic: non-owners lose admin access (support accounts exempt), DeepL is skipped, no analytics digest, the public payload drops Business content and `publicFeatures` hides pages.
- Basic includes the full contact page with Google reviews. The public menu shows the restaurant's default language and accepts only a logo and one header cover photo.
- **Downgrades never delete data.** It comes back on upgrade.
- Admin: locked sections keep their nav entry with a "Business" label and render `PlanLockedState`; inline controls use `PlanLock`.

## Rules

- `startTrial`: a free Basic branch that never had a trial or subscription (no `stripe_subscription_id`, no `current_period_end`) gets a manual Business `trialing` row ending in 14 days. No Stripe, no card; it works the same in Venezuela.
- `checkout`: Basic activates an eligible single branch directly. Business opens Stripe Checkout and grants a Stripe trial only to branches that never had one (same rule as `startTrial`, so an admin trial is never followed by a second one).
- `changePlan`: moving a paid Business branch to free Basic uses the Customer Portal cancellation flow. The Stripe webhook applies Basic when the subscription ends.
- Billing writes are owner-only (`billing.manage`).
- Never infer state from the Checkout response.
- `restaurant_stripe_accounts` holds each restaurant's own Stripe Connect account (see [Payments](payments.md)).
- Stripe webhooks are the source of truth for paid subscription state.

## Plans billed outside Stripe

Admin Business trials and staff-activated plans share one shape: no `stripe_subscription_id` and an end date in `current_period_end`. Ops-created `trialing` rows keep it `NULL` and never expire.

- **Sign-up** (`/empezar`, `modules/signup/`): creates the restaurant on free Basic, published, with an `active` Basic row and no end date. One restaurant per email (an email with any membership is refused), behind Turnstile and an email code.
- **Business trial** (Admin › Billing, `startBusinessTrial` in `create-checkout-session.ts`): see `startTrial` above.
- **Manual plan** (Lab › Restaurantes, `modules/lab/lab-subscriptions.ts`): staff activate free Basic, record a Business payment made outside Stripe (Venezuela: Zelle, Binance, Pago Móvil), or extend a trial.
- **Daily cron** (`manual-subscription-jobs.ts`): sends reminders five days before a manual Business trial or plan ends. At expiry it cancels the subscription and sets the effective plan to Basic. A single-branch restaurant stays online on free Basic; with several branches the expired branch goes offline (Basic is single-location, see `assertPlanAllowed`). The `trial-ended` / `plan-ended` emails say which, through `menuOnline`. Activating Basic or Business republishes an offline menu.
- **Venezuela**: the admin displays a WhatsApp button for paid Business. The Business trial and Basic activation are available directly in the admin.
- `writeBranchPlan` (`sync-subscription-state.ts`) updates the effective plan, theme and public cache for Stripe, Lab and Basic activation.

## Founder price

The first 100 Business restaurants (both markets) pay 39/month for their first year. `branch_subscriptions.founder` marks them; the count is public (`signup.founders`) and drives the landing and admin copy. Spain: Checkout adds `STRIPE_COUPON_FOUNDER` while places remain and the webhook sets the flag from metadata. Venezuela: staff tick "Founder" in Lab. A place is taken when the payment lands, so two simultaneous checkouts can both take the last one.

## Data

| Table                        | Holds                                                        |
| ---------------------------- | ------------------------------------------------------------ |
| `stripe_customers`           | Stripe customer per restaurant (`schema/billing.ts`)         |
| `branch_subscriptions`       | One per branch: `trialing`, `active`, `past_due`, `canceled` |
| `restaurant_stripe_accounts` | Stripe Connect account per restaurant                        |

## Key files

| Concern           | Path                                                                         |
| ----------------- | ---------------------------------------------------------------------------- |
| Router + handlers | `apps/api/src/modules/billing/` (`sync-subscription-state.ts` is the funnel) |
| Stripe            | `apps/api/src/lib/stripe/stripe-provider.ts`                                 |
| Repository        | `packages/db/src/repositories/billing.repository.ts`                         |
| Admin UI          | `apps/admin/src/app/routes/_auth.billing.tsx`                                |

## Limitations

- `STRIPE_PRICE_BUSINESS` is the only paid price; the webhook ignores subscriptions on any other price. Annual billing or a price change needs `syncSubscriptionState` to map by product.
- Live mode needs live prices, secret key and webhook secret together.
