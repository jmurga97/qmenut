# Pickup orders need no guest account or code

A guest sends a pickup order with a name, phone and email, and no account, password or
one-time code. The order link in its emails is the only key to the order, and the device
remembers the contact and past order links only if the guest asks it to. Card details are
entered on Stripe's hosted checkout and never reach Qmenut. We accept that someone can
send an order with made-up details; staff acceptance and the phone number let the
restaurant catch it, and order creation is rate-limited per IP and per email.

## Considered Options

- **Email code before every pay-at-pickup order**: deferred; it is the first fix if fake
  orders appear, but it costs conversion before there is a problem. Orders paid online
  need it least, since a charged card shows intent.
- **Email code to see order history on any device**: rejected for now; each order's email
  already carries its link.
- **A guest account**: rejected; it is the sign-up the channel exists to avoid.
