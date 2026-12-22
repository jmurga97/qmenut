import { Outlet } from "@tanstack/react-router";

import { VenueCodeCard } from "~/features/loyalty/components/venue-code-card";
import { i18n } from "~/lib/i18n";
import { useSelectedBranch } from "~/shared/hooks/use-selected-branch";

/** Counter tabs (Operativa, Club): guests use the venue code for both, so it heads every one of them. */
export function LoyaltyVenueLayout() {
  const branch = useSelectedBranch();
  if (!branch) return <Outlet />;
  return (
    <>
      <VenueCodeCard
        branchId={branch.id}
        description={i18n.t(
          "loyalty___Cambia solo. Tus clientes lo introducen para sumar sellos y los socios del Club para canjear.",
        )}
        heading={i18n.t("loyalty___Código de esta sucursal")}
        key={branch.id}
      />
      <Outlet />
    </>
  );
}
