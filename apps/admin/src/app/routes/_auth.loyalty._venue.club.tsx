import { can } from "@qmenut/permissions";
import { createFileRoute, redirect } from "@tanstack/react-router";

import { ClubPage } from "~/features/club/club-page";

export const Route = createFileRoute("/_auth/loyalty/_venue/club")({
  beforeLoad: ({ context }) => {
    if (!can(context.roleCode, "loyalty.operate")) redirect({ to: "/loyalty", throw: true });
  },
  component: ClubPage,
});
