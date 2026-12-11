# Unanswered pickup orders expire and pause ordering

Staff accept or reject every pickup order. An order nobody answers within 10 minutes
expires, and the guest is told by email. After two orders in a row expire, the branch's
ordering pauses itself and staff must turn it back on. This is the opposite of unanswered
stamp requests ([ADR 0007](0007-unanswered-stamp-requests-are-accepted.md)): a stamp
accepted by default costs the restaurant little, but an order accepted by default sends a
guest to collect food nobody made. Delivery marketplaces (Uber Eats, Smood) settle the
same way: silence cancels, and repeated silence pauses the store. The automatic pause
matters more here because Qmenut restaurants answer from a phone, not a kitchen terminal.

## Considered Options

- **Accept every order automatically**: rejected for now; it needs a kitchen device that
  is always on, and an item out of stock becomes a cancellation after payment instead of
  a rejection before it. Add it as a branch setting when a restaurant asks.
- **Wait until someone answers**: rejected; the guest cannot tell whether to set off.
- **Expire without pausing**: rejected; one unattended phone turns every new order into
  an expiry email.
