# Landing markets

The landing offers Spanish and Venezuelan versions at `/es/` and `/ve/`. The root and the legacy `/precios` and `/empezar` URLs send visitors to their market with a temporary redirect, read from Cloudflare's `CF-IPCountry` header. Legacy URLs fall back to Venezuela; the root shows a market chooser to everyone else, crawlers included.

Basic is free without a card in both markets. Business is 55 EUR per month in Spain and 55 USD per month in Venezuela, plus taxes. `/empezar` opens the 14-day Business demo. Owners with one location can activate free Basic in Billing after the demo. Spain uses Stripe for Business, and Venezuela pays the QMenut team directly. The contact numbers in `apps/landing/src/lib/markets.ts` are placeholders.
