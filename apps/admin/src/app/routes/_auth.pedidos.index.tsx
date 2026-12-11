import { createFileRoute } from "@tanstack/react-router";

import { OrdersPage } from "~/features/ordering/orders";

export const Route = createFileRoute("/_auth/pedidos/")({ component: OrdersPage });
