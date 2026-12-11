import { createFileRoute } from "@tanstack/react-router";

import { SettingsPage } from "~/features/ordering/settings";

export const Route = createFileRoute("/_auth/pedidos/ajustes")({ component: SettingsPage });
