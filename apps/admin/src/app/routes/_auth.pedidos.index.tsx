import { createFileRoute } from "@tanstack/react-router";

import { OrdersPage } from "~/features/ordering/orders";
import { getSelectedBranch } from "~/shared/api";

export const Route = createFileRoute("/_auth/pedidos/")({
  // Starts the inbox query on link intent, so the first visit doesn't suspend on a cold cache.
  loader: async ({ context }) => {
    const branch = await getSelectedBranch(context);
    if (branch)
      void context.queryClient.prefetchQuery(context.trpc.admin.ordering.list.queryOptions({ branchId: branch.id }));
  },
  component: OrdersPage,
});
