# Pickup orders can be paid at pickup

Each branch chooses its payment options for pickup orders: online, at pickup, or both. An
order paid at pickup reaches the restaurant at once as an unpaid order, and staff mark it
paid when the guest collects it. Online payment goes to the restaurant's own payment
account; Qmenut never holds the money. This lets ordering ship before any payment
integration, and lets Venezuelan restaurants, which Stripe cannot onboard, take orders
with the counter payments they already accept (cash, card, Pago Móvil). We accept the
risk of unpaid orders nobody collects; the guest's phone is required so staff can chase
them, and a branch can offer online payment only.

## Considered Options

- **Online payment required**: rejected; Venezuela would have no ordering until a
  non-Stripe payment route exists, and the first release would wait on Stripe.
- **Pay at pickup only for the first release**: rejected; Spain's restaurants have Stripe
  Connect ready, and online payment is what cuts no-shows.
