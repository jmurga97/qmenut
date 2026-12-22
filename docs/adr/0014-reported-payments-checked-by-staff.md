# Reported payments are checked by staff before accepting

A branch can let guests pay before the order is prepared through rails with no API Qmenut can
use: Pago Móvil, bank transfer, Zelle, Binance. The guest pays to the details the branch shows
and sends the reference with the order; staff find the payment in their own bank or wallet and
then accept the order, or reject it as "payment not found". The money goes straight to the
restaurant and Qmenut never holds it, as in [ADR 0009](0009-pickup-orders-can-be-paid-at-pickup.md).
Venezuelan competitors (Wink by Yummy) take these rails the same way, and it works for every
restaurant on day one with no credentials stored.

We accept that a reference can be fake or mistyped and that only a person catches it; the
10-minute window ([ADR 0010](0010-unanswered-pickup-orders-expire.md)) bounds how long staff
have to look. A rejected order whose money did arrive is refunded by the restaurant outside
Qmenut.

## Considered Options

- **Pago Móvil checked automatically from the start** (aggregator or bank API): deferred; it
  needs each restaurant's bank credentials stored by Qmenut and an aggregator contract. It plugs
  into the same flow later: the check replaces the person, not the order states.
- **In-person payment only in Venezuela**: rejected; delivery and busy pickup counters need the
  payment settled before the food leaves.
