# Production checklist

Open items before public launch (or when onboarding a new standalone Cloudflare account). Delete a line when it is done.

## Before a paying customer

- [ ] **Stripe live mode.** Live price IDs, live `STRIPE_SECRET_KEY`, live webhooks (`/webhooks/stripe` + `/webhooks/stripe-connect`), and a Customer Portal that switches Basic ↔ Business.
- [ ] **Image delivery.** R2 bucket (`MEDIA_BUCKET` → `qmenut-media`), public custom domain matching `MEDIA_PUBLIC_URL`, and **Cloudflare Image Transformations** enabled on that zone so `/cdn-cgi/image/...` serves resized variants. See [Image uploads](image-uploads.md).
- [ ] **Cloudflare Email Service.** Sending domain verified (SPF/DKIM/DMARC) and `SEND_EMAIL` `allowed_sender_addresses` matching `FROM.email` in `apps/api/src/lib/email/email.ts`.
- [ ] **Workers Observability alerts.** Issues alert automation configured in the Cloudflare dashboard for `qmenut-api` and `qmenut-web`.

## Before public traffic

- [ ] **Security headers.** `apps/web/public/_headers` only sets asset caching (and `server.ts` sets HSTS). Add CSP, `X-Content-Type-Options`, and `Referrer-Policy` for the font and image origins in use.
- [ ] **Open Graph fallback.** Tenants without a branch photo all share `og-default.png`.
- [ ] **Backups.** Write down the D1 Time Travel / export policy and schedule a tested export + restore of `TENANT_THEME` KV.
- [ ] **Timezone at intake.** The tenant script defaults to `Europe/Madrid`; intake and admin must require the real zone outside Spain.
- [ ] **Digest unsubscribe.** Owners get the 15-day digest with no opt-out.
