import { createFileRoute } from "@tanstack/react-router";

import { getPromotionQueryOptions } from "~/features/promotions/api";
import { PromotionEditorPage } from "~/features/promotions/pages/promotion-pages";

export const Route = createFileRoute("/_auth/menu/promotions/$promotionId")({
  loader: async ({ context, params }) => {
    if (!context.promotionsBranchId) return;
    await context.queryClient.query({
      ...getPromotionQueryOptions({ promotionId: params.promotionId, trpc: context.trpc }),
      staleTime: "static",
    });
  },
  component: function PromotionRoute() {
    return <PromotionEditorPage promotionId={Route.useParams().promotionId} />;
  },
});
