# Pickup 1: ordering on the public menu

Status: planned 2026-11-27. Release 1 (Spain). Needs [plan 0](0-order-model.md). No Stripe:
online payment goes to a simulated page until [plan 3](3-stripe-dev.md). Reported payment and
payment methods are release 2; release 1 shows online and "Pagar al recoger".

## One implementation, five looks

The templates (`fine`, `her`, `fast`, `cafe`, `tapas`) are presets over the same Lit components
and `--qm-*` tokens ([Theming](../../domains/theming.md)). Ordering is built once in
`packages/ui` + `apps/web`, styled only through tokens and preset geometry (radius, border,
`badgeShape`), and checked in all five with the dev switcher (`?template=` / `Cmd+1…5`) and
`e2e/tests/web/templates.spec.ts` snapshots. No per-template component.

Everything renders only when `publicFeatures.ordering.enabled`. With ordering off the menu is
byte-for-byte what it is today.

## Guest flow

```mermaid
flowchart LR
  m[Menu] -->|"+ on row / Añadir in modal"| c[(Cart · localStorage)]
  c --> bar[Cart bar: 3 · 24,50 €]
  bar --> p["/pedido: lines · pickup time · contact · note · payment option"]
  p -->|in person| s["/pedido/$token status"]
  p -->|reported: method details · reference| s
  p -->|online| f[Simulated payment, dev] --> s
```

## Components (`packages/ui`)

| Component         | Layer    | What                                                                                                                                          |
| ----------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `qm-quantity`     | atom     | − n + stepper, 1–20, labelled buttons.                                                                                                        |
| `qm-option-group` | molecule | Radio (single) or checkbox (multiple) list with price deltas; honours `isRequired`, `minSelect`, `maxSelect`; shows "Obligatorio" and errors. |
| `qm-cart-line`    | molecule | Name, choices, quantity, line total, remove; "No disponible a esa hora" state.                                                                |
| `qm-cart-bar`     | organism | Sticky bottom bar (count, total, "Ver pedido"); respects safe-area and the nav bar.                                                           |
| `qm-order-status` | organism | Big counter number, status steps (received → accepted → ready), pickup time, branch address/phone.                                            |

`qm-dish-row` gets an optional add button slot; `qm-featured` and `qm-recommended-list` reuse it,
so every dish surface adds through the same handler. Tests in the existing
`atoms/molecules/organisms.test.ts` files only for the selection rules in `qm-option-group`.

## Web (`apps/web/src/features/ordering/`)

- **Cart store**: `cart-store.ts`, `useSyncExternalStore` over `localStorage` key
  `qm-cart:<branchId>` (no new dependency). Lines keep `dishId`, `optionIds`, `extraIds`,
  `quantity`, and the display price used for `expectedTotal`. Dropped silently when a dish is no
  longer in the payload.
- **Add to cart**: row "+" adds directly when the dish has no required group; otherwise it opens the
  dish modal. `menu-dish-modal-content.tsx` swaps the read-only `QmDishExtras` for
  `qm-option-group` + `qm-quantity` + "Añadir · 12,50 €" (disabled until required groups are met).
  Dishes in closed categories show no add affordance.
- **`/{-$locale}/pedido`**: one page, no wizard. Lines (edit quantity, remove), pickup time
  (as soon as possible "≈ 13:20" or a select of today's times from `ordering.status`), contact
  (name, phone, email, `autocomplete` attributes, `inputmode`), note, "Recordar mis datos en este
  dispositivo", payment: the options the branch offers (online, in person, reported) and, for in person or
  reported, its methods; a reported method shows its details with copy buttons (bank, phone,
  RIF/cédula, Zelle email, Binance ID), the amount in that method's currency (Bs. at the branch
  rate, surcharge included), and fields for the reference and, for Pago Móvil, the payer's phone
  and bank; allergen icons per line
  (EU 1169/2011 requires allergen info before the purchase), total in the selected display
  currency, link to the privacy policy, and "Enviar pedido" / "Pagar".
  Closed or paused: the page explains and disables sending; the cart is kept.
- **Errors**: `PRICE_CHANGED` refreshes the menu query and shows the new total for re-confirmation;
  `TOO_MANY_REQUESTS`, unavailable lines and closed time each get a plain message.
- **`/{-$locale}/pedido/$token`**: `ordering.get`, polled every 10 s while not final; "Cancelar
  pedido" while `received`; after acceptance "Llama al local" with the phone. Token pages are
  `noindex`, never edge-cached, not in the sitemap.
- **Remembered device data** (only if ticked): contact and the last 10 order tokens in
  `localStorage`; a "Mis pedidos" link appears on `/pedido` when tokens exist.
- **Simulated payment (dev only)**: when the payment option is `online` and the API runs with
  `ORDERING_FAKE_PAYMENTS=true` (local and E2E, never production), `place` returns a `checkoutUrl`
  to `/pedido/pago-simulado?order=…` with "Pagar" / "Fallar" buttons calling a dev-only
  `ordering.devCompletePayment`. Plan 3 replaces the URL with Stripe's.
- **Nav**: no new tab; the cart bar is the entry point. `/pedido` reuses the public route layout.
- **i18n**: every string in the web locale files, all active languages.
- **Analytics events** in `event-catalog.ts`: `cart_item_added { dish_id, source }`,
  `cart_opened`, `checkout_started { payment_option }`, `order_sent { payment_option }`. Sync and
  admin display are plan 2.

Mobile basics: inputs ≥ 16 px
(no zoom), bar above `env(safe-area-inset-bottom)`, no hover-only affordances.

## Steps

1. UI components + stories/dev page; tokens only.
2. Cart store and add-to-cart on row, modal, featured, recommended.
3. `/pedido` page against plan 0's `ordering.status` and `ordering.place`.
4. Status page, cancel, remembered data.
5. Simulated payment route and dev mutation.
6. Analytics events, i18n, E2E: add with required option → send in person → status → cancel; send reported with a
   reference; and
   one snapshot per template of the modal with options and of `/pedido`.

## Verification

`bun run check`, `bun run lint`, `bun run build`, `bun run test`, `bun run test:e2e`
(templates spec updated). Manual pass on a phone in all five templates.

## Out of scope

Real payments (plan 3), tips, packaging fees, minimum order, promo codes, loyalty stamps for
orders, re-order from history, schedule-aware ordering of categories not shown now.
