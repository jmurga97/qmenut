# Online pickup payments go through hosted Stripe Checkout, captured on acceptance

A guest paying online leaves the menu for Stripe Checkout on `checkout.stripe.com`, as a
direct charge on the restaurant's connected account, and returns to the order link. Card
details never reach a Qmenut page, which keeps Qmenut in PCI's lightest scope (SAQ A) and
needs no per-domain wallet setup for the many tenant domains. Checkout only authorizes the
card: the order reaches staff once the authorization succeeds, and the charge is captured
when staff accept it. A rejected or expired order releases the hold instead of being
refunded, so the restaurant pays no Stripe fee for orders it never made.

## Considered Options

- **Payment form embedded in the menu (Payment Element or embedded Checkout)**: rejected;
  it loads Stripe.js on every tenant's menu, widens the CSP, may need each custom domain
  registered for Apple Pay and Google Pay, and leaves a card form to test in every template.
- **Charge at checkout, refund on rejection**: rejected; every rejected or expired order
  would cost the restaurant Stripe's fee and show the guest a charge and a refund.
