import { Button, InlineMessage } from "@jmurga97/components";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { i18n } from "~/lib/i18n";
import { trpc } from "~/lib/trpc";

import { getBillingOverviewQueryOptions } from "../api";

const DAY_MS = 86_400_000;
const UPSELL_SNOOZE_KEY = "qmenut-business-upsell-snoozed-until";

function upsellSnoozed(): boolean {
  try {
    return Number(window.localStorage.getItem(UPSELL_SNOOZE_KEY)) > Date.now();
  } catch {
    return false;
  }
}

/** Free Basic owners are invited to Business; "Ahora no" hides it for a week. */
function BusinessUpsell({ canTry }: { canTry: boolean }) {
  const [hidden, setHidden] = useState(upsellSnoozed);
  if (hidden) return null;

  function snooze() {
    try {
      window.localStorage.setItem(UPSELL_SNOOZE_KEY, String(Date.now() + 7 * DAY_MS));
    } catch {
      // Without storage it shows again on the next start.
    }
    setHidden(true);
  }

  return (
    <InlineMessage className="admin-trial-banner" title={i18n.t("billing___Lleva tu carta a Business")} tone="info">
      <p className="admin-copy">
        {i18n.t(
          "billing___Fotos de tus platos, promociones, tus colores y tipografías, tu propio dominio, idiomas y fidelización.",
        )}{" "}
        {canTry ? i18n.t("billing___Pruébalo 14 días gratis, sin tarjeta.") : null}
      </p>
      <div className="ming-cluster">
        <Link className="admin-link" to="/billing">
          {canTry ? i18n.t("billing___Probar Business gratis") : i18n.t("shared___Ver planes")}
        </Link>
        <Button onClick={snooze} size="sm" variant="ghost">
          {i18n.t("billing___Ahora no")}
        </Button>
      </div>
    </InlineMessage>
  );
}

/**
 * Owners on a Business trial or staff-activated plan see how long is left, and a way to pay once a menu went dark.
 * Owners on free Basic see an invitation to Business instead.
 */
export function TrialBanner() {
  const { data } = useQuery(getBillingOverviewQueryOptions({ trpc }));
  // Days left only needs to be right when the panel opens.
  const [now] = useState(Date.now);
  // A single branch that fell back to free Basic stays online and needs no banner.
  const branch = data?.branches.find(
    (item) =>
      !item.hasStripeSubscription && item.currentPeriodEnd !== null && (item.planCode === "business" || !item.isActive),
  );
  if (!branch?.currentPeriodEnd) {
    const basic = data?.branches.find((item) => item.planCode === "basic" && item.isActive);
    // Same rule as the billing page: a branch that had a Stripe subscription or an end date already had its trial.
    return basic ? <BusinessUpsell canTry={!basic.hasStripeSubscription && basic.currentPeriodEnd === null} /> : null;
  }

  const link = (
    <Link className="admin-link" to="/billing">
      {i18n.t("billing___Activar plan")}
    </Link>
  );

  if (!branch.isActive) {
    return (
      <InlineMessage className="admin-trial-banner" tone="error" title={i18n.t("billing___Tu menú no está publicado")}>
        {i18n.t("billing___Terminó tu periodo. Activa tu plan para volver a publicarlo; no hemos borrado nada.")} {link}
      </InlineMessage>
    );
  }

  const daysLeft = Math.max(0, Math.ceil((branch.currentPeriodEnd - now) / DAY_MS));
  const message =
    branch.status === "trialing"
      ? i18n.t("billing___Te quedan {{count}} días de prueba.", { count: daysLeft })
      : i18n.t("billing___Tu plan vence en {{count}} días.", { count: daysLeft });
  // A paid manual plan only needs a nudge near its end.
  if (branch.status === "active" && daysLeft > 7) return null;

  return (
    <InlineMessage className="admin-trial-banner" tone={daysLeft <= 5 ? "warning" : "info"}>
      {message} {link}
    </InlineMessage>
  );
}
