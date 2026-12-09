# Pickup 2: admin, analytics and notifications

Status: planned 2026-11-27. Needs [plan 0](0-order-model.md); can run alongside [plan 1](1-public-ui.md).
Release 1: Lab switch, settings, inbox and notifications (steps 1–4). Reported-payment cards and
payment-method settings are release 2; buyers and analytics come after release 1.

## Admin sections (`apps/admin/src/features/ordering/`)

Nav entry "Pedidos". Without ordering access the section shows a locked state with "Habla con
nosotros" (WhatsApp), not a plan label: access is agreed, not bought ([Ordering access](../../../CONTEXT.md#ordering)).

### Inbox (`/pedidos`, `ordering.operate`)

Built for a phone on the counter.

- Columns (tabs on phones): **Nuevos** (received, with a 10-minute countdown), **En preparación**
  (accepted), **Listos** (ready). "Hoy" history below with final states.
- Card: big number, pickup time ("Lo antes posible · 13:20"), lines with choices and note,
  payment badge ("Pagado" / "Paga al recoger · Efectivo $" / "Pago reportado · Pago Móvil ·
  ref. 004512 · Bs. 4.350,00"), contact name and tap-to-call phone.
- Reported orders: Aceptar reads "Pago recibido, aceptar" and Rechazar offers "Pago no
  encontrado"; the card shows reference, payer phone and bank, and the amount to look for.
- Actions: Aceptar (optional "Retrasar +10 / +20 / +30 min"), Rechazar, Listo, Entregado (in person:
  "Cobrado y entregado"), No recogido, Cancelar (confirm; says "Se reembolsará el importe" when paid).
- Pause switch in the header, with the reason when automatic ("Pausado: 2 pedidos sin responder").
- Refresh: poll `list` every 10 s while visible (the bell's 1/min is too slow for a 10-minute
  window); push is the main signal. A sound on new orders while the tab is open.
- `CONFLICT` from a second device shows "Otro dispositivo ya respondió" and refreshes.

### Settings (`/pedidos/ajustes`, `ordering.manage`)

On/off, payment options (online disabled with a link to Billing › Stripe when the account isn't
`connected`; hidden in Venezuela), payment methods (kind, label, details, currency, surcharge %, in person
and/or reported, order), prep time, and categories closed to ordering (toggle per category,
also as a switch in the category editor).

### Buyers (`/pedidos/compradores`, `ordering.manage`)

One query over `orders` grouped by `contact_email` per restaurant: name and phone of the
latest order, orders, total spent, last order, not-collected count, and a link to their loyalty card
when that email has one in this restaurant. Search by name/email/phone. No export and no marketing
use (no consent collected). Row → that buyer's orders.

## Analytics (`apps/admin/src/features/analytics/`, block "Pedidos")

Sales (D1, real orders; shown apart from business signals):

| Metric                           | Definition                                                                 |
| -------------------------------- | -------------------------------------------------------------------------- |
| Pedidos                          | Orders that reached `received`.                                            |
| Ventas                           | Sum of `total` of collected orders, split online / al recoger.             |
| Ticket medio                     | Ventas / collected orders.                                                 |
| Platos más pedidos               | Quantity by `dish_id` from order lines.                                    |
| Pedidos por hora                 | By local hour of `created_at`.                                             |
| Resultado                        | Collected, rejected, expired, cancelled, not collected (share of Pedidos). |
| Tiempo hasta aceptar             | Median `accepted_at − received`.                                           |
| Compradores nuevos / que repiten | By email: first order in the period vs earlier orders.                     |
| Pedidos por 100 visitas          | Pedidos / `menu_view_daily.visits` × 100.                                  |

Funnel (PostHog, anonymous, visits = distinct sessions): menu visit → `cart_item_added` →
`cart_opened` → `checkout_started` → `order_sent`. The PostHog sync writes the daily per-branch
session counts into `event_counter_daily` under codes `funnel.cart`, `funnel.cart_opened`,
`funnel.checkout`, `funnel.sent` (no new table). Every step comes from PostHog, so ad-blocked
sessions drop out of all steps alike; the admin labels it "Embudo (estimado)" next to the exact
D1 sales. Update [Analytics](../../domains/analytics.md) with the new metrics.

## Notifications

Admin texts in `notifications/services.ts` for plan 0's events:

| Type              | Text                                             | Push   |
| ----------------- | ------------------------------------------------ | ------ |
| `order.received`  | "Pedido #12 · 3 platos · 24,50 € · 13:20"        | `each` |
| `order.cancelled` | "El cliente canceló el pedido #12"               | `each` |
| `ordering.paused` | "Pedidos en pausa: 2 sin responder. Reactívalos" | `each` |

`order.received` is handled when accepted, rejected, cancelled or expired, so its push is dropped
and the bell count falls. Push links open `/pedidos` on the right branch. Update
[Notifications](../../domains/notifications.md) and [Notifications UX](../../design/notifications-ux.md).

Guest emails are plan 0.

## Lab

Lab › Restaurantes › branch: "Pedidos" switch calling `lab.ordering.setAccess`, with the date it was
granted. That is the whole commercial gate.

## Steps

1. Lab switch.
2. Settings page and category toggle.
3. Inbox with polling, actions, pause, sound.
4. Notification texts and push links.
5. Buyers page.
6. Analytics block, PostHog sync for funnel codes, docs.

## Verification

`bun run check`, `bun run lint`, `bun run build`; E2E: grant access in Lab → enable → place order
(plan 1 or tRPC) → accept with delay → ready → collected; expiry twice → paused banner and
notification. Screenshot review on a phone width.
