# Billing

Basic is free without a card or an expiry date. Business uses one subscription per branch and offers a 14-day trial. See [Plan features](../sales/plan-features.md).

```mermaid
sequenceDiagram
  participant O as Owner (admin)
  participant A as qmenut-api
  participant S as Stripe
  O->>A: billing.checkout(branch, plan) / changePlan
  A->>S: Business Checkout / Portal cancellation or upgrade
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

- `checkout`: Basic activates an eligible single branch directly. Business opens Stripe Checkout and grants a trial to branches that have never had one.
- `changePlan`: moving to free Basic uses the Customer Portal cancellation flow. The Stripe webhook applies Basic when the subscription ends. The portal also supports upgrading a legacy paid Basic subscription to Business.
- Billing writes are owner-only (`billing.manage`).
- Stripe webhooks are the source of truth for paid subscription state.

## Plans billed outside Stripe

Self-serve demos and staff-activated plans share one shape: no `stripe_subscription_id` and an end date in `current_period_end`. Ops-created `trialing` rows keep it `NULL` and never expire.

- **Demo** (`/empezar`, `modules/signup/`): Business, `trialing`, 14 days. One per email (an email with any membership is refused). Its later Checkout gets no Stripe trial.
- **Manual plan** (Lab › Restaurantes, `modules/lab/lab-subscriptions.ts`): staff activate free Basic, record a Business payment made outside Stripe (Venezuela: Zelle, Binance, Pago Móvil), or extend a demo.
- **Daily cron** (`manual-subscription-jobs.ts`): sends reminders five days before a manual Business plan or demo ends. At expiry it cancels the subscription, sets the effective plan to Basic, and takes the menu offline. Activating Basic or Business republishes the menu.
- **Venezuela**: the admin displays a WhatsApp button for Business. Basic activation is available directly in the admin.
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

| Concern               | Path                                                                         |
| --------------------- | ---------------------------------------------------------------------------- |
| Router + handlers     | `apps/api/src/modules/billing/` (`sync-subscription-state.ts` is the funnel) |
| Stripe / plan catalog | `apps/api/src/lib/stripe/stripe-provider.ts`, `lib/billing/plan-catalog.ts`  |
| Repository            | `packages/db/src/repositories/billing.repository.ts`                         |
| Admin UI              | `apps/admin/src/app/routes/_auth.billing.tsx`                                |

## Limitations

- `STRIPE_PRICE_BUSINESS` is the current recurring price. `STRIPE_PRICE_BASIC` recognizes existing paid subscriptions in Stripe webhooks.
- The webhook maps one price per plan. Annual billing or a price change needs `planCodeFor` to map by product.
- Live mode needs live prices, secret key and webhook secret together.
