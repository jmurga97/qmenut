import { createFileRoute } from "@tanstack/react-router";

import { ClubTerms } from "~/features/club/club";
import { buildPageHead } from "~/features/menu/seo/build-page-head";
import { getPublicMenuQueryOptions } from "~/shared/public-menu/public-menu-query-options";

export const Route = createFileRoute("/{-$locale}/club/condiciones")({
  loader: async ({ context, params }) =>
    context.queryClient.query({
      ...getPublicMenuQueryOptions({ host: context.tenant.host, locale: params.locale, trpc: context.trpc }),
      staleTime: "static",
    }),
  head: ({ loaderData, match }) =>
    buildPageHead({ loaderData, match, noIndex: true, path: "/club/condiciones", titleKey: "club.seoTitle" }),
  component: ClubTerms,
});
