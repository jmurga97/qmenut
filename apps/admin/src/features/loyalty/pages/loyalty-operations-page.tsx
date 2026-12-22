import { PendingRedemptionsPanel } from "~/features/loyalty/components/pending-redemptions-panel";
import { StampRequestsPanel } from "~/features/loyalty/components/stamp-requests-panel";
import { i18n } from "~/lib/i18n";
import { NoBranchState } from "~/shared/components/state/no-branch-state";
import { useSelectedBranch } from "~/shared/hooks/use-selected-branch";

export function LoyaltyOperationsPage() {
  const branch = useSelectedBranch();
  if (!branch)
    return (
      <NoBranchState description={i18n.t("loyalty___Crea una sucursal para mostrar el código de fidelización.")} />
    );
  return (
    <>
      <StampRequestsPanel branchId={branch.id} key={`stamps-${branch.id}`} />
      <PendingRedemptionsPanel
        branchId={branch.id}
        key={`redemptions-${branch.id}`}
        titleId={"loyalty-redemptions-title"}
      />
    </>
  );
}
