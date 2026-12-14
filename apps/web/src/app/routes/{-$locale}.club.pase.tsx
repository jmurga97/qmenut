import { createFileRoute } from "@tanstack/react-router";

import { ClubPass } from "~/features/club/club";
import { buildPageHead } from "~/features/menu/seo/build-page-head";
import { getPublicMenuQueryOptions } from "~/shared/public-menu/public-menu-query-options";

export const Route = createFileRoute("/{-$locale}/club/pase")({
  // Stripe returns here with the Checkout session; the emailed link carries the pass in the fragment instead.
  validateSearch: (s: Record<string, unknown>): { session_id?: string } =>
    typeof s.session_id === "string" ? { session_id: s.session_id } : {},
  loader: async ({ context, params }) =>
    context.queryClient.query({
      ...getPublicMenuQueryOptions({ host: context.tenant.host, locale: params.locale, trpc: context.trpc }),
      staleTime: "static",
    }),
  head: ({ loaderData, match }) => {
    const head = buildPageHead({ loaderData, match, noIndex: true, path: "/club/pase", titleKey: "club.seoTitle" });
    // The pass page holds the member's token: never send it to another site.
    return { ...head, meta: [...head.meta, { name: "referrer", content: "no-referrer" }] };
  },
  component: ClubPass,
});
