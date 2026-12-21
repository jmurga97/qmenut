import { canMember } from "@qmenut/permissions";
import { createFileRoute, redirect } from "@tanstack/react-router";

import { UsersPage } from "~/features/users/pages/users-page";

export const Route = createFileRoute("/_auth/users")({
  beforeLoad: ({ context }) => {
    const member = { roleCode: context.roleCode, email: context.session?.user.email ?? "" };
    if (!canMember(member, "users.manage")) redirect({ to: "/", throw: true });
  },
  component: UsersPage,
});
