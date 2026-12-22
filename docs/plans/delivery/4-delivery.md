# Ordering 4: delivery with the restaurant's own riders

Status: planned 2026-12-09 (grill after the [Wink comparison](../../sales/competencia-wink.md)).
Release 3: after pickup in Spain (release 1) and Venezuela (release 2).
Needs [plan 0](../pickup/0-order-model.md), [plan 1](../pickup/1-public-ui.md) and
[plan 2](../pickup/2-admin.md); online payment needs [plan 3](../pickup/3-stripe-dev.md).

Goal: a guest orders from the menu to an address inside the branch's delivery radius, pays
online, reports a payment or pays on delivery, and one of the restaurant's riders takes the
order from a queue in the rider app, picks it up and marks it delivered.

## Decisions

Vocabulary is in [CONTEXT.md › Ordering](../../../CONTEXT.md#ordering).

| Topic         | Decision                                                                                                                                                   |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Order model   | Same `orders` table, `fulfillment = 'delivery'`. [ADR 0013](../../adr/0013-one-order-model-for-pickup-and-delivery.md)                                     |
| Riders        | The restaurant's own. No Yummy or third-party couriers.                                                                                                    |
| Rider app     | Native app (Expo, iOS and Android). Riders take orders from a queue; staff don't assign. [ADR 0015](../../adr/0015-riders-claim-orders-in-a-native-app.md) |
| Delivery fee  | One flat fee per branch, plus a maximum distance from the branch. No zones or polygons.                                                                    |
| Address       | Text, reference point and a pin on a map. Distance is a straight line from the branch's coordinates.                                                       |
| Payment       | Online, reported, or on delivery (cash, Pago Móvil or card at the door) when the branch turns it on.                                                       |
| Live tracking | None. The guest sees the status steps and, once a rider takes the order, the rider's first name and phone.                                                 |
| Delivery time | As soon as possible (prep time + the branch's delivery minutes) or a later time today, like pickup.                                                        |

## Lifecycle

Pickup's lifecycle up to `ready`, then:

```mermaid
stateDiagram-v2
  accepted --> accepted: rider takes it (rider_id set)
  ready --> ready: rider takes it
  ready --> out_for_delivery: rider picked it up (needs rider)
  out_for_delivery --> delivered: rider (on delivery: "cobrado y entregado")
  out_for_delivery --> not_delivered: rider or staff (guest not found, refused)
  out_for_delivery --> cancelled: staff (refund if paid online)
```

A rider can take an order once it is `accepted`, so they can wait for it at the counter. Staff can
release a taken order back to the queue until it is `out_for_delivery`. Taking is a conditional
`UPDATE … WHERE rider_id IS NULL`; zero rows → `CONFLICT` ("Otro repartidor ya lo tomó").

## Data model

`branch_ordering_settings` gains:

| Column                | Notes                                                                |
| --------------------- | -------------------------------------------------------------------- |
| `delivery_enabled`    | The restaurant's own on/off for delivery. Pickup keeps `is_enabled`. |
| `delivery_fee`        | Integer cents, source currency.                                      |
| `delivery_max_meters` | Straight-line limit from the branch. Needs branch coordinates.       |
| `delivery_minutes`    | Added to prep time for the earliest delivery time. Default 30.       |
| `delivery_min_order`  | Optional subtotal minimum, integer cents.                            |
| `pay_on_delivery`     | Pay at the door. Independent from `pay_in_person` (pickup).          |

`orders` gains (null for pickup; SQL check that delivery rows have address and coordinates):

| Column                                                 | Notes                                                              |
| ------------------------------------------------------ | ------------------------------------------------------------------ |
| `delivery_address`, `delivery_reference`               | What the rider reads. Reference: "edificio azul, piso 3, apto 3B". |
| `delivery_lat`, `delivery_lng`                         | From the pin. Opens Google Maps or Waze in the rider app.          |
| `delivery_meters`                                      | Distance at send time, for the inbox and analytics.                |
| `delivery_fee`                                         | Copied from settings; part of `total`.                             |
| `rider_id`, `taken_at`, `picked_up_at`, `delivered_at` | `rider_id` → the rider's user id.                                  |

`rider_devices`: `user_id`, `expo_push_token` (unique), `platform`, `last_seen_at`. One row per
installed app; deleted on sign-out or when Expo reports the token gone.

Riders are restaurant members with a new role `rider` (`packages/permissions`: `ROLE_CODES` gains
`rider`, permission `delivery.ride` only) limited to their branches through the existing branch
access. They have no admin access: the admin refuses the `rider` role at sign-in with a message
pointing to the app.

## Backend

- `ordering.place` accepts `fulfillment: "delivery"` with `{ address, reference, lat, lng }`:
  delivery enabled and branch has coordinates → distance ≤ `delivery_max_meters` (haversine, one
  runnable check) → subtotal ≥ minimum → fee added → same price check. Errors `OUT_OF_RANGE` and
  `BELOW_MINIMUM`.
- `ordering.status` returns `delivery: { fee, maxMeters, minOrder, earliestAt, times, payOnDelivery }`.
- Rider router `rider.*` (`delivery.ride`, branch access): `queue()` (accepted or ready delivery
  orders without rider in the rider's branches), `mine()`, `take({ id })`, `pickedUp({ id })`,
  `delivered({ id, collected? })`, `notDelivered({ id, reason })`, `registerDevice`,
  `unregisterDevice`, `cashSummary({ day })` (in-person delivery totals the rider collected today,
  by method, to hand over at the end of the shift).
- Staff: `admin.ordering.release({ id })`, `markNotDelivered`, and delivery settings in
  `saveSettings`.
- Notifications: `order.ready_for_delivery` goes to every rider of the branch through Expo Push
  (new channel next to web push in the notifications queue, [ADR 0006](../../adr/0006-notifications-through-cloudflare-queues.md));
  a taken order sends no more pushes. Staff get `order.not_delivered`.
- Guest emails: `order-out-for-delivery` (rider name and phone), `order-delivered`,
  `order-not-delivered`.

## Public menu (plan 1 additions)

- `/pedido` gets "Retiro" / "Delivery" when both are on. Delivery shows the map pin (Leaflet,
  already used on the contact page; "Usar mi ubicación" through the browser), address and
  reference fields, the fee, and an out-of-range message before sending. No paid geocoding.
- Status page steps: Recibido → Preparando → En camino → Entregado; rider name and "Llamar".

## Admin (plan 2 additions)

- Inbox cards: address, distance, fee, rider (or "Sin repartidor"), "Liberar" while taken.
  A "En camino" column on wide screens.
- Settings: delivery block (on/off, fee, max km, minutes, minimum, pay on delivery), disabled with
  a link to the branch address when the branch has no coordinates.
- Team: invite a rider (role `rider`, branches) with the app download links.
- Analytics: delivery vs pickup split, average delivery time (`delivered_at − picked_up_at`),
  not-delivered share.

## Rider app (`apps/riders`, Expo + Expo Router)

- Sign-in: email OTP through Better Auth's Expo client, the same accounts as the admin.
- Tabs: **Disponibles** (queue, pull to refresh + push), **Mis pedidos** (taken, with
  "Recogido", "Entregado", "No entregado"), **Caja** (cash summary).
- Order screen: number, address, reference, guest name and call button, "Abrir en Maps / Waze",
  lines, payment ("Pagado" or "Cobrar Bs. 4.350,00 · Pago Móvil").
- tRPC client against `/trpc` with the session token; no business logic in the app.
- Builds through EAS; internal testing tracks first (TestFlight, Play internal). Needs the Apple
  and Google developer accounts (external setup).
- Design: Ming components don't run on React Native; the app uses the Ming tokens (ink on paper,
  Geist) in its own small component set.

## Steps

1. Role `rider`, permissions, admin sign-in refusal, Team invite.
2. Schema additions + `bun run db:generate -- --name delivery_orders`.
3. `place`/`status` delivery branch, distance helper with its check, rider router, staff release.
4. Expo push channel in notifications, `rider_devices`.
5. Public `/pedido` delivery mode and status steps.
6. Admin inbox, settings, analytics additions.
7. `apps/riders`: sign-in, queue, take, pick up, deliver, cash summary, push.
8. Seed a dev branch with delivery on and one rider; E2E for web and admin; the app tested on a
   simulator and one Android phone.

## Verification

`bun run check`, `bun run lint`, `bun run build`; E2E: delivery order in range → accept → rider
takes it through tRPC → picked up → delivered; out-of-range order refused; two riders taking the
same order → one `CONFLICT`. Rider app on the iOS simulator and an Android device against the dev
Worker.

## Out of scope

Live map tracking, staff assignment, zones and polygons, third-party couriers (Yummy, Ridery),
national shipping (MRW, Zoom), tips, rider pay and settlements, proof-of-delivery photos, batching
several orders per trip, background GPS.

## Pricing

Not decided. Reference: Wink Básico includes delivery with the restaurant's fleet for
$35/month + IVA ([plan features](../../sales/plan-features.md#ordering-in-venezuela)).
