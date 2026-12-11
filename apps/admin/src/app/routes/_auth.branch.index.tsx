import { createFileRoute } from "@tanstack/react-router";

import { GeneralSection } from "~/features/branch/pages/general-section";

export const Route = createFileRoute("/_auth/branch/")({
  component: GeneralSection,
  // `?bienvenida=1` comes from the self-serve sign-up redirect.
  validateSearch: (search: Record<string, unknown>): { bienvenida?: true } =>
    search.bienvenida ? { bienvenida: true } : {},
});
