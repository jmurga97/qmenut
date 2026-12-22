import { canMember } from "@qmenut/permissions";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useRouteContext } from "@tanstack/react-router";

import { trpc } from "~/lib/trpc";
import { getTenantQueryOptions, isFeatureEnabled } from "~/shared/api";
import { useBranchStore } from "~/shared/stores/branch-store";

import type { Permission, PlanFeature } from "@qmenut/permissions";

export function useCan(permission: Permission): boolean {
  const { data: tenant } = useSuspenseQuery(getTenantQueryOptions({ trpc }));
  const { session } = useRouteContext({ from: "/_auth" });
  return canMember({ roleCode: tenant.roleCode, email: session?.user.email ?? "" }, permission);
}

export function useFeature(feature: PlanFeature): boolean {
  const { data: tenant } = useSuspenseQuery(getTenantQueryOptions({ trpc }));
  const selectedBranchId = useBranchStore((state) => state.selectedBranchId);
  return isFeatureEnabled({ branches: tenant.branches, selectedBranchId, feature });
}
