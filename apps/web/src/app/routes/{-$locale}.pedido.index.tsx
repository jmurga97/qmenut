import { createFileRoute } from "@tanstack/react-router";

import { buildPageHead } from "~/features/menu/seo/build-page-head";
import { Checkout } from "~/features/ordering/checkout";
import { getPublicMenuQueryOptions } from "~/shared/public-menu/public-menu-query-options";

export const Route = createFileRoute("/{-$locale}/pedido/")({
  // Stripe's cancel_url carries the unpaid order so the checkout page can release it.
  validateSearch: (s: Record<string, unknown>): { order?: string } =>
    typeof s.order === "string" ? { order: s.order } : {},
  loader: async ({ context, params }) =>
    context.queryClient.query({
      ...getPublicMenuQueryOptions({ host: context.tenant.host, locale: params.locale, trpc: context.trpc }),
      staleTime: "static",
    }),
  head: ({ loaderData, match }) => {
    const head = buildPageHead({ loaderData, match, noIndex: true, path: "/pedido", titleKey: "order.seoTitle" });
    // Order links carry the guest's token: never send it to another site.
    return { ...head, meta: [...head.meta, { name: "referrer", content: "no-referrer" }] };
  },
  component: Checkout,
});
