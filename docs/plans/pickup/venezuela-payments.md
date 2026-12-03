# Pickup in Venezuela: payment limitations and options to explore

Status: research notes 2026-11-27, input for the next grill. Nothing here is decided except
that the restaurant keeps managing its own money ([ADR 0009](../../adr/0009-pickup-orders-can-be-paid-at-pickup.md)).

## What works on day one

Pay at pickup. Plans 0–2 ship ordering in Venezuela with `pay_at_pickup` only: guests pay at the
counter in whatever the restaurant already takes (USD cash, Pago Móvil, punto de venta, Zelle,
Binance). Prices are in the USD source currency with the VES derived display price at the
restaurant-selected rate; the order stores that rate (`ves_rate`) so staff and guest see the same
Bs. amount.

## Limitations

| Limitation                                                                         | Effect                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stripe does not onboard Venezuelan businesses. `stripeCountryFor` maps only `ESP`. | No Stripe Connect account, so plan 3 does not apply.                                                                                                                                                                                                                         |
| The "US LLC" workaround (restaurant opens a US company to get Stripe)              | It is the restaurant's legal and tax decision, not something Qmenut can offer. Stripe screens beneficial owners, and Venezuela's sanctions status is a moving target (Stripe's Bridge reclassified Venezuela to "prohibited"). Needs legal advice before Qmenut suggests it. |
| A guest's USD debit card (Zinli, foreign cards)                                    | Doesn't help on its own: the card works anywhere, but the _merchant_ still needs an account in a supported country.                                                                                                                                                          |
| PayPal                                                                             | Venezuelan accounts are heavily limited: merchant payouts excluded, withdrawals to Venezuelan banks blocked. Sources conflict on receiving.                                                                                                                                  |
| Pago Móvil                                                                         | No public API. Automatic checking needs a bank API (BNC, Mercantil C2P, BDV, Banesco reference lookup) with a corporate account, or a paid aggregator (Cachicamo, Pabilo, Pagolink, Cobrix). Without that, staff check the reference by hand.                                |
| Binance Pay                                                                        | Merchant API needs Binance KYB, and Binance warns it may not support some territories. In Venezuela merchants mostly take it through Crixto (Sunacrip-registered, settles in Bs. to the merchant's bank).                                                                    |
| Zelle                                                                              | US bank to US bank, no merchant API; verified by hand.                                                                                                                                                                                                                       |
| Fees and refunds                                                                   | Each rail has its own refund story (none automatic for Pago Móvil or Zelle). "Cancelled order refunded in full" (plan 0) can only be promised for rails with an API.                                                                                                         |

## Options for the next grill

Ordered by effort; all keep the money in the restaurant's own account.

1. **"Report payment" on the order link.** The guest pays by Pago Móvil, Zelle or Binance to details
   the restaurant shows, then enters the reference (and bank or email). The order is still unpaid
   until staff confirm it in the inbox. No integration, works for every rail. Biggest question: do
   staff accept the order before or after the reference is checked?
2. **Pago Móvil checked automatically** through one aggregator (Cachicamo or Pabilo) or one bank API,
   using the restaurant's own credentials. Needs a credential per restaurant, which is the opposite
   of the Stripe model (no secret per restaurant today).
3. **Binance Pay merchant** (restaurant's own KYB'd merchant account, API key per restaurant), or
   via Crixto.
4. **Stripe for restaurants with a foreign entity** (Spain, US): already works if the restaurant's
   Qmenut country is set to that entity's country; needs a rule for currency (USD vs EUR) and the
   country/market mismatch.
5. **PayPal**: last; limited for Venezuelan merchants.

Questions to settle then: which rails each beta restaurant actually uses today, whether Qmenut will
hold any per-restaurant payment credentials (secrets in D1, encryption, rotation), and what
"refund" means for rails without an API.

## Sources

- [PayPal: countries and supported features](https://developer.paypal.com/docs/payouts/standard/reference/country-feature/)
- [Airtm: withdrawing PayPal in Venezuela](https://www.airtm.com/en/blog/personal-finances/how-to-withdraw-money-from-paypal-in-venezuela/)
- [Binance Merchant: accepting USDT](https://merchant.binance.com/es-MX/how-to-accept/usdt)
- [CriptoNoticias: Crixto and Binance Pay](https://www.criptonoticias.com/comunidad/adopcion/crixto-binance-pay-claves-pagos-usdt-venezuela/)
- [El Diario: Binance Pay through Crixto in Venezuela](https://eldiario.com/2025/08/02/binance-pay-crixto-pagos-usdt-venezuela/)
- [Cachicamo: bank support for Pago Móvil and C2P](https://docs.cachicamo.app/payments/venezuela)
- [Pabilo: payment verification API](https://pabilo.app/docs/verify-payments)
- [Pagolink](https://pagolink.co/) · [Cobrix API](https://www.cobrix.co/integraciones-api/)
- [Protos: Bridge reclassifies Venezuela](https://protos.com/stripe-stablecoin-unit-bridge-denies-shipping-trucks-to-company-in-venezuela/)
- [Countries where Stripe isn't available](https://usllcglobal.com/guides/countries-where-stripe-not-available)
- [Zinli and wallets in Venezuela](https://diariodelosandes.com/asi-funcionan-las-principales-apps-financieras-y-billeteras-virtuales-que-operan-en-venezuela)
