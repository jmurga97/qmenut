# qmenut docs

Multi-tenant restaurant menu SaaS built as a standalone 3-Worker Cloudflare stack (`api`, `web`, `admin`). Owners run menu, brand, promotions, loyalty, ordering, club, and reservations from an admin; diners see a per-branch public menu on the restaurant's own domain.

Docs describe what the code does today. **Code wins**: if a page disagrees with it, fix the page. `file:line` references drift; trust the path and symbol.

## Read first

```mermaid
flowchart LR
  a[Architecture] --> m[Multi-tenancy] --> t[Theming] --> c[Custom domains] --> f[Any feature page]
  a --> s[Standalone deployment]
  g[CONTEXT.md<br/>product vocabulary] -.-> f
```

1. [Architecture](architecture.md): Workers, Cloudflare bindings, request flow, data, observability, code layers.
2. [Standalone client deployment](operations/standalone-deployment.md): complete guide to provisioning, customizing, bootstrapping, and deploying into a client's own Cloudflare account.
3. [Multi-tenancy](domains/multi-tenancy.md): tenant model and isolation. Every feature depends on it.
4. [Theming](domains/theming.md) and [Custom domains](domains/custom-domains.md): how a branch gets its look and its host.
5. [CONTEXT.md](../CONTEXT.md): the words to use (restaurant, branch, guest, stamp request…).

## Map

| Area       | Pages                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Domains    | [Multi-tenancy](domains/multi-tenancy.md) · [Theming](domains/theming.md) · [Custom domains](domains/custom-domains.md) · [Menu](domains/menu.md) · [Promotions](domains/promotions.md) · [i18n](domains/i18n.md) · [Loyalty](domains/loyalty.md) · [Analytics](domains/analytics.md) · [Reservations](domains/reservations.md) · [Notifications](domains/notifications.md) · [Billing](domains/billing.md) · [Payments](domains/payments.md) · [Referrals](domains/referrals.md) · [Auth](domains/auth.md) · [QR](domains/qr.md)                                                                |
| Apps       | [Public menu Worker](apps/web-public-menu.md) · [Public menu PWA](apps/web-pwa.md) · [Admin](apps/admin.md) · UI kit: [packages/ui/CONTRIBUTING.md](../packages/ui/CONTRIBUTING.md)                                                                                                                                                                                                                                                                                                                                                                                                              |
| UX design  | [Loyalty](design/loyalty-ux.md) · [Reservations](design/reservations-ux.md) · [Notifications](design/notifications-ux.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Decisions  | [ADRs](adr/): retranslate (0002), WhatsApp removed (0003), reservation access by email (0004), notifications via Queues (0006), unanswered stamp requests accepted (0007), reservations booked + email confirm (0008), pickup paid at pickup / theme presets (0009), unanswered orders expire (0010), no guest account (0011), hosted Checkout + capture on accept (0012), one order model (0013), reported payments (0014), riders app (0015), emailed club pass (0016), direct R2 images + Cloudflare Image Transformations (0017)                                                             |
| Operations | [Standalone deployment](operations/standalone-deployment.md) · [Deployment](operations/deployment.md) · [Database migrations](operations/database-migrations.md) · [Testing](operations/testing.md) · [Performance and caching](operations/performance-and-caching.md) · [Image uploads](operations/image-uploads.md) · [Branch maps](operations/branch-geocoding.md) · [Google reviews](operations/google-reviews.md) · [Stripe E2E](operations/stripe-e2e-testing.md) · [Restaurant intake](operations/onboarding-intake.md) (ES) · [Production checklist](operations/production-checklist.md) |
| Business   | [sales/](sales/) (Spanish): playbook, sales sheets, plan features, landing copy, beta readiness                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

## Writing docs

- State what is true. No history, no "previously", no dated verification logs — that's git's job.
- One diagram beats three paragraphs. Use Mermaid.
- Point at config (`wrangler.jsonc`, schema) instead of copying IDs and values.
- Feature pages use: Status · Data model · Backend · Frontend · Example · Key files · Limitations.
- A decision with a real trade-off gets an ADR in `adr/`. Delete a superseded ADR and mention it in its replacement.
