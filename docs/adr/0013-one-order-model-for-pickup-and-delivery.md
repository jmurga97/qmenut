# One order model for pickup and delivery

Pickup and delivery orders live in the same `orders` and `order_lines` tables, told apart by a
`fulfillment` column. Delivery adds nullable columns (address, coordinates, fee, rider) and states
after `ready`; pricing, payment, acceptance, expiry, the inbox, buyers and analytics are written
once. Nothing was built when delivery was confirmed, so naming the tables for orders costs
nothing now and saves a table rename and a data migration later.

## Considered Options

- **`pickup_orders` now, a separate `delivery_orders` later**: rejected; every query over orders
  (inbox, buyers, analytics, jobs) would union two tables.
- **`pickup_orders` now, renamed later**: rejected; renaming a populated D1 table means a
  rebuilt table and a migration window for no gain.
