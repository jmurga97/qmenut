import { createFileRoute } from "@tanstack/react-router";

import { LoyaltyVenueLayout } from "~/features/loyalty/pages/loyalty-venue-layout";

export const Route = createFileRoute("/_auth/loyalty/_venue")({
  component: LoyaltyVenueLayout,
});
