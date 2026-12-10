# Landing markets

The landing offers Spanish and Venezuelan versions at `/es/` and `/ve/`. The root and the legacy `/precios` and `/empezar` URLs send visitors to their market with a temporary redirect, read from Cloudflare's `CF-IPCountry` header. Legacy URLs fall back to Venezuela; the root shows a market chooser to everyone else, crawlers included.

Basic is free without a card in both markets. Business is 55 EUR per month in Spain and 55 USD per month in Venezuela, plus taxes. Every sign-up CTA reads "Empieza hoy gratis": `/empezar` creates the restaurant on free Basic, published, with no template or color step (Basic always renders the fixed `qmenut` template). The 14-day Business trial, without a card, starts later from Admin › Billing. Spain uses Stripe for Business, and Venezuela pays the QMenut team directly. The contact numbers in `apps/landing/src/lib/markets.ts` are placeholders.
