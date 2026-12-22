# Ordering in Venezuela: payment limitations and options

Status: research notes 2026-11-27; options 1 and 2 decided in the 2026-12-09 grill after the
[Wink comparison](../../sales/competencia-wink.md). The restaurant keeps managing its own money
([ADR 0009](../../adr/0009-pickup-orders-can-be-paid-at-pickup.md)).

## Decided

| When          | What                                                                                                                                                                                                                                                                                                                                                              |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Release 2     | In-person payment and **reported payment** ([ADR 0014](../../adr/0014-reported-payments-checked-by-staff.md)) through three rails: **Pago Móvil** (Bs. at the order's rate), **Zelle** (email only, USD) and **Binance** (Pay ID or email, USD). The branch lists its methods with details; the guest pays and sends the reference; staff check before accepting. |
| After release | No third-party aggregator (Pagolink and Pabilo reviewed and dropped 2026-12-12). Automatic checking, if it comes, is built into Qmenut with the banks, on the same flow: the check confirms the reference instead of a person.                                                                                                                                    |
| Later         | Zinli as a fourth reported rail, international cards (see [International cards](#international-cards)), Binance Pay merchant, Cashea (instalments; Wink has it). Split payment across methods ("pago combinado") is out until a restaurant asks.                                                                                                                  |

What the market expects, from Wink's live checkout (Cocos Altagua, 2026-12-09): prices in USD
("REF") with Bs. at the BCV rate, methods Zelle, Pago Móvil, transfer, Venmo, USD cash and
combined payment, IGTF calculated per order, and the customer's cédula asked before payment. Qmenut
covers the methods with `branch_payment_methods`, IGTF with the per-method surcharge, and keeps
cédula out ([ADR 0011](../../adr/0011-pickup-orders-need-no-guest-account.md)); reported Pago Móvil
asks only reference, payer phone and bank.

## What works on day one

In-person payment: guests pay at the counter, or at the door on delivery ([plan 4](../delivery/4-delivery.md)),
in whatever the restaurant already takes (USD cash, Pago Móvil, punto de venta, Zelle,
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

1. **"Report payment" on the order link.** _Decided for release 2, sent with the order rather than
   after it._ The guest pays by Pago Móvil, Zelle or Binance to details
   the restaurant shows, then enters the reference (and bank or email). The order is still unpaid
   until staff confirm it in the inbox. No integration, works for every rail. Biggest question: do
   staff accept the order before or after the reference is checked?
2. **Pago Móvil checked automatically** _(parked 2026-12-12: only once Qmenut is a registered
   company in Venezuela and can sign an integrator agreement with a bank)_ through the
   bank API of the restaurant's own bank (aggregators dropped 2026-12-12). Only the receiving bank
   matters: a Pago Móvil from any bank lands in the restaurant's account. Needs a credential per
   restaurant (or one integrator agreement per bank), which is the opposite of the Stripe model (no
   secret per restaurant today).
3. **Binance Pay merchant** (restaurant's own KYB'd merchant account, API key per restaurant).
   Crixto is an aggregator and was dropped with the others.
4. **Stripe for restaurants with a foreign entity** (Spain, US): already works if the restaurant's
   Qmenut country is set to that entity's country; needs a rule for currency (USD vs EUR) and the
   country/market mismatch.
5. **PayPal**: last; limited for Venezuelan merchants.

Questions to settle then: which rails each beta restaurant actually uses today, whether Qmenut will
hold any per-restaurant payment credentials (secrets in D1, encryption, rotation), and what
"refund" means for rails without an API.

## International cards

Status: research notes 2026-12-12, nothing decided.

Many Venezuelan guests hold a USD card that isn't from a Venezuelan bank: Binance Card, OKX Card,
Zinli, or a debit card on a US bank account. Diaspora paying for a delivery to family in Venezuela
and tourists are the same case.

**Who the card is from doesn't matter; who the merchant is does.** These are ordinary Visa or
Mastercard cards, and Stripe Checkout takes them like any other. What blocks Stripe is the
merchant side: the restaurant needs its own Stripe account with an entity and bank account in a
supported country, and Venezuela isn't one. Qmenut can't take the card on the restaurant's behalf
either: that makes Qmenut the merchant of record holding the restaurant's money, which breaks
[ADR 0009](../../adr/0009-pickup-orders-can-be-paid-at-pickup.md) and is money transmission.

| Path                                         | Who it serves                                                                                                                                  | State                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Pay through the wallet behind the card**   | Most local card holders: a Binance or OKX card spends a Binance or OKX balance, Zinli is a wallet, a US card sits on an account that has Zelle | Mostly covered today: Binance and Zelle are reported rails. Zinli (person-to-person transfer by email or phone) would be a fourth kind with the same shape as Binance; add it when a restaurant asks. OKX only if asked. Zinli has had reports of mass account blocks in 2026.                                                                                                 |
| **Stripe, restaurant with a foreign entity** | Restaurants that already have a US (or Spanish) company and bank account                                                                       | Already built ([ADR 0012](../../adr/0012-online-pickup-payments-through-hosted-stripe-checkout.md)) if the restaurant's Stripe country is that entity's. Open: currency rule (USD vs EUR), adding `USA` to `stripeCountryFor`, and Stripe's screening of Venezuelan owners and operations. Qmenut doesn't recommend opening a company; that's the restaurant's legal decision. |
| **Venezuelan acquirer taking foreign cards** | Every restaurant, through its own bank                                                                                                         | No online merchant offering found. Mercantil's portal takes foreign Visa, Mastercard, Diners and Discover, but as a remittance into a Bs. account (4% paid by the sender), not as a merchant checkout. Ask each bank's merchant area. Sanctions talk around Visa and Mastercard in Venezuela is a risk for any card path.                                                      |

Recommendation: cover local card holders with reported rails (add Zinli on request) and leave card
processing for a restaurant that already has a foreign entity (Stripe path) or a Venezuelan bank
that offers foreign cards online. Real card processing matters mostly for diaspora and tourists,
who rarely order pickup.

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
- [Mercantil: foreign cards through its payments portal](https://finanzasdigital.com/mercantil-banco-permite-servicio-de-envio-directo-de-remesas-al-pais/) · [El Diario on the 4% fee](https://eldiario.com/2023/12/05/mercantil-envio-de-divisas-desde-el-exterior-procedimiento/)
- [Reports of Zinli account blocks, 2026](https://www.descubre.vc/noticia/usuarios-reportan-bloqueos-masivos-en-la-billetera-digital-zinli-2026-03-26)
- [Portafolio: possible sanctions on Visa and Mastercard in Venezuela](https://www.portafolio.co/internacional/visa-y-mastercard-saldrian-como-mecanismos-de-pago-en-venezuela-527791)
