# Pickup 5: get back to your order, and a cart button in the nav

Status: planned 2026-12-12. Builds on [plan 1](1-public-ui.md) and [plan 4](4-dish-sheet-ordering.md), both still
**uncommitted on `develop`** together with the owner's own edits (`apps/web/src/features/ordering/{checkout,status}.tsx`,
web i18n resources, `apps/admin/src/features/ordering/orders.tsx`). Build on top; revert nothing.

## Problem

After sending an order the guest lands on `/pedido/<token>`. If they leave it (Contacto, Destacados, close the tab)
the only ways back are the browser's back button, an email that only goes out on some status changes, or the
"Mis pedidos" list in `/pedido`, which exists only when "Recordar mis datos" was ticked and which nobody reaches
because `CartBar` (the only link to `/pedido`) hides once the cart is empty, and sending an order empties it.

## Decisions (owner, 2026-12-12)

- **Always remember orders on the device**, in `localStorage`, with no checkbox and no login. It stores only the
  order token and display facts (no name, phone or email), so it is strictly-necessary storage and needs no consent.
  The "Recordar mis datos y pedidos" checkbox keeps governing the contact data only; reword it to
  "Recordar mis datos en este dispositivo" in every locale.
- **Floating "your order" button above the nav bar** while an order is in progress, on every public page
  (menu, Destacados, Contacto, Reservar, Puntos), linking to `/pedido/<token>`.
- **Cart button inset in the centre of the nav bar**, only when ordering is enabled for the tenant
  (`menu.publicFeatures.ordering.enabled`; "delivery" in the owner's words is the pickup ordering we have today,
  delivery will reuse the same flag later).
- Not now: device fingerprinting (unreliable, needs consent), push notifications, OTP recovery from another device.

## 1. Remember orders (`apps/web/src/shared/ordering/`)

- New key `qm-orders:<branchId>` next to `qm-cart:<branchId>`, read and written with `useLocal` / `saveLocal`
  (`cart-state.ts`). Value: up to 10 `{ token, number, pickupAt, placedAt }`, newest first.
- Write it in `checkout.tsx` `sent()` for every order, before the Stripe redirect too (an `awaiting_payment`
  order is in progress). Drop the `tokens` list from the `:remember` entry; "Mis pedidos" reads `qm-orders`.
  Migrate: on first read, fold any old `:remember.tokens` into `qm-orders` (no number known: show "Pedido · n").
- "In progress" is the server's status, not a guess: one small hook (`useActiveOrder`) takes the newest entry
  whose `pickupAt` is less than ~12 h old and asks `trpc.ordering.get` for it
  (statuses `awaiting_payment | received | accepted | ready`, same `ongoing` list as `status.tsx`: move it to
  one shared constant, don't copy it). Poll every 30 s only while the tab is visible and the order is ongoing.
  `NOT_FOUND` or a finished status (`collected`, `not_collected`, `expired`, `rejected`, `cancelled`) → the button
  hides; keep the entry for "Mis pedidos".
- The abandoned-Stripe path (`/pedido?order=…` cancels the order) must remove nothing from history but the
  button disappears because the status becomes `cancelled`.
- Storage disabled (private mode): `saveLocal` already falls back to memory; nothing else to do.

## 2. Floating order button

- Rendered once in `public-route-layout.tsx`, next to `<CartBar />`, hidden on `/pedido/*` routes (the guest is
  already there).
- Content: status word + pickup time, e.g. "Pedido #12 · En preparación · 17:34", with `ready` emphasised
  ("¡Listo para recoger!"). Tap → `/pedido/<token>`. Accessible name says the same.
- Position: above the nav bar, respecting the floating/bar/solid nav variants and `env(safe-area-inset-bottom)`;
  never covers the cart button from section 3. One element; when there is both an active order and a non-empty
  cart, the order button stacks above the cart bar (or shrinks to a pill): verify both at 320 px.
- Style through theme tokens only (`--qm-order-*`, `--qm-nav-*`, accent): no per-template branches. Probably a
  small `qm-` organism in `packages/ui` (like `qm-cart-bar`), or reuse `qm-cart-bar` if its slots fit: check first.

## 3. Cart button in the nav bar

- `QmNavBar` is a `role="tablist"` of `qm-tab`s. The cart is an action, not a tab: give `qm-nav-bar` a named slot
  (e.g. `center`) rendered between the tabs, outside the roving-focus/tab semantics, and split the tabs around it
  (first half / second half; with an odd count the extra tab goes left). Keyboard arrows keep moving between tabs only.
- The button sits inset in the bar ("notched"): raised circle in the accent fill with the bag icon and a count badge
  (`useCart().count`), shape from `--qm-order-*` and `--qm-nav-*`. Tap → `/pedido`. Empty cart: still visible,
  leads to `/pedido` where "Mis pedidos" lives.
- Only when ordering is enabled. With ordering off, the nav is exactly as today (check every template).
- `CartBar` (the wide "Ver pedido · total" bar): owner to confirm whether it stays when the nav has the cart
  button. Default: keep it on the menu while the cart has items (it shows the total), since the nav button alone
  doesn't. Ask before removing it.

## 4. Also

- The order email already goes out on `received` with the link (`manageUrl` in `announce`,
  `apps/api/src/modules/ordering/messages.ts`), but only when the guest left an email. No change here; just make
  sure the floating button and the email link land on the same page.
- i18n: new labels in every `apps/web/src/lib/i18n/resources/*.ts` (`es` is the source shape; `ca-valencia`
  inherits from `ca`).

## Constraints

- Follow `AGENTS.md`. No new tests unless the owner asks. Do not commit, do not switch branches.
- E2E relies on `Añadir · <dish>`, `qm-dish-modal`, `qm-allergen` and the nav tab names
  (`e2e/tests/web/navigation-journey.spec.ts`): keep them. The new centre button must not be a `tab`.
- Mobile: touch targets ≥ 44 px, `:active` feedback, no ungated `:hover`, safe-area padding.

## Verify

1. `preview_start` `api` and `web`; restart `web` after editing `packages/ui` CSS (SSR caches Lit stylesheets).
   Tenant `http://fine.localhost:<port>/es/?template=<fine|cafe|fast|her|bistro>` has ordering on.
2. Place an order (OTP not needed; pay in person), go to Destacados and Contacto: the floating button shows the
   status and takes you back. Close the tab, reopen the menu: still there. Cancel the order from its page: the
   button goes away; "Mis pedidos" still lists it.
3. Cart button: centred and inset in the nav on all five templates, count badge follows the cart; with ordering
   off (another tenant or the admin switch) the nav is unchanged. Arrow keys still cycle the tabs only.
4. 320 px with an active order and a full cart; screenshots of each template.
5. `bun run lint`, `bun run check`, `bun run test`, `bun run build`.
