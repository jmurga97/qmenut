import { createFileRoute } from "@tanstack/react-router";

import { ClubJoin } from "~/features/club/club";
import { buildPageHead } from "~/features/menu/seo/build-page-head";
import { getPublicMenuQueryOptions } from "~/shared/public-menu/public-menu-query-options";

export const Route = createFileRoute("/{-$locale}/club/")({
  loader: async ({ context, params }) =>
    context.queryClient.query({
      ...getPublicMenuQueryOptions({ host: context.tenant.host, locale: params.locale, trpc: context.trpc }),
      staleTime: "static",
    }),
  head: ({ loaderData, match }) =>
    buildPageHead({ loaderData, match, noIndex: true, path: "/club", titleKey: "club.seoTitle" }),
  component: ClubJoin,
});
