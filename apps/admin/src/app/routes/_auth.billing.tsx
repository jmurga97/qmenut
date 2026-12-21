import { canMember } from "@qmenut/permissions";
import { noop } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";

import { getBillingOverviewQueryOptions } from "~/features/billing/api";
import { BillingPage } from "~/features/billing/pages/billing-page";

export const Route = createFileRoute("/_auth/billing")({
  component: BillingPage,
  beforeLoad: ({ context }) => {
    const member = { roleCode: context.roleCode, email: context.session?.user.email ?? "" };
    if (!canMember(member, "billing.manage")) redirect({ to: "/", throw: true });
  },
  loader: ({ context }) => {
    void context.queryClient
      .query({ ...getBillingOverviewQueryOptions({ trpc: context.trpc }), staleTime: "static" })
      .catch(noop);
  },
});
