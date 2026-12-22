# Club membership is proved by an emailed pass link

A guest who pays for a club plan gets no account and no one-time code. After Stripe Checkout the
pass opens on that device, and an email carries a link to it. The link holds a signed token
(membership id + token version) in the URL fragment; the page keeps it in `localStorage` and
removes it from the address bar. On a new device the guest asks for the link again by email;
each resend bumps the token version, so the pass works on one device at a time. Owning the inbox
is the proof, and Stripe collected that email when the guest paid.

The membership is not attached to the loyalty card, whose email is unverified and can be
re-registered from any device: that is fine for free stamps but not for something the guest pays
for every month.

## Considered Options

- **Membership on the loyalty card, email code on a new device**: rejected; same protection,
  plus a code screen and changes to the free card's signup.
- **Email code for every card**: rejected; adds friction to the free stamps signup.
- **Staff look members up by name in the admin**: deferred; a fallback for guests without their
  phone if a café asks for it.
- **A guest account**: rejected; it is the sign-up the channel exists to avoid
  ([ADR 0011](0011-pickup-orders-need-no-guest-account.md)).

## Consequences

- A member can still lend their phone; the window's allowance limits what that costs.
- Every resend signs out the member's other devices.
