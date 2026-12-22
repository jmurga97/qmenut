# Riders take delivery orders from a queue in a native app

The restaurant's riders use a native app (Expo, iOS and Android), signed in with the same
accounts as the admin under a `rider` role. Accepted delivery orders without a rider appear in a
queue for every rider of the branch, with a push; the first rider who takes one gets it, and
staff can only release it back. A native app gives reliable push and opens the phone's maps
apps; the queue matches how small Venezuelan fleets already work over WhatsApp groups ("¿quién
lo lleva?") and needs no dispatcher.

We accept two app-store releases to maintain, store review delays, and a separate small UI kit
(Ming's Lit components don't run on React Native). Live tracking is not in the first version.

## Considered Options

- **Rider role inside the admin PWA**: rejected; web push and background behaviour
  on phones are weaker, and riders would carry the whole admin.
- **Separate web app**: rejected for the same reasons, with a second login surface to secure.
- **Staff assign each order**: rejected; it needs someone watching the inbox to dispatch, the
  same bottleneck the 10-minute expiry guards against.
