import { createFileRoute } from "@tanstack/react-router";

import { StandsPage } from "~/features/stands/stands-page";

export const Route = createFileRoute("/stands")({ component: StandsPage });
