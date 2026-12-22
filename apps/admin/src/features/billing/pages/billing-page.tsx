import { Badge, Button, InlineMessage } from "@jmurga97/components";
import { buttonVariants } from "@jmurga97/components/button";
import { PLAN_CODES } from "@qmenut/permissions";
import { Suspense } from "react";

import { i18n } from "~/lib/i18n";
import { PageHeader } from "~/shared/components/page-header";
import { CardSkeleton } from "~/shared/components/state/loading-state";

import { useBillingController, usePaymentsController } from "../hooks/use-billing-controller";

import type { BadgeProps } from "@jmurga97/components";
import type { PlanCode } from "@qmenut/permissions";

// Connected restaurants own a full Stripe account: they sign in to Stripe directly, no login link.
const STRIPE_DASHBOARD_URL = "https://dashboard.stripe.com";

type Tone = NonNullable<BadgeProps["tone"]>;

const SUBSCRIPTION_STATUS: Record<string, { label: string; tone: Tone }> = {
  trialing: { label: i18n.t("billing___En prueba"), tone: "info" },
  active: { label: i18n.t("billing___Activa"), tone: "success" },
  past_due: { label: i18n.t("billing___Pago pendiente"), tone: "warning" },
  canceled: { label: i18n.t("billing___Cancelada"), tone: "neutral" },
};
const PLAN_LABELS: Record<PlanCode, string> = {
  basic: i18n.t("billing___Básico"),
  business: i18n.t("billing___Business"),
};
const ACCOUNT_STATUS = {
  none: {
    label: i18n.t("billing___Sin conectar"),
    tone: "neutral",
    description: i18n.t("billing___Conecta tu cuenta para cobrar con tarjeta los pedidos y el Club."),
  },
  pending: {
    label: i18n.t("billing___Pendiente"),
    tone: "warning",
    description: i18n.t("billing___Stripe aún necesita algunos datos para activar los cobros."),
  },
  connected: {
    label: i18n.t("billing___Conectada"),
    tone: "success",
    description: i18n.t("billing___Los cobros con tarjeta están activos."),
  },
  disabled: {
    label: i18n.t("billing___Desactivada"),
    tone: "error",
    description: i18n.t("billing___Stripe ha desactivado los cobros. Revisa los avisos en tu panel de Stripe."),
  },
} satisfies Record<string, { label: string; tone: Tone; description: string }>;

export function BillingPage() {
  return (
    <div className={"ming-page admin-page"}>
      <PageHeader
        description={i18n.t("billing___El plan de cada sucursal y los cobros online del restaurante.")}
        kicker={i18n.t("billing___Facturación")}
        title={i18n.t("billing___Plan y cobros")}
      />
      <div className="ming-stack ming-stack--loose">
        <Suspense fallback={<CardSkeleton rows={2} />}>
          <BillingBranches />
        </Suspense>
        {/* Its own boundary: the account status is a Stripe round trip and must not hold up the plans. */}
        <Suspense fallback={<CardSkeleton rows={1} />}>
          <PaymentsCard />
        </Suspense>
      </div>
    </div>
  );
}

function PaymentsCard() {
  const controller = usePaymentsController();
  const { available, status } = controller.account;
  if (!available) return null;
  // A disabled account is still the restaurant's: they resolve it in Stripe, not by onboarding again.
  const hasAccount = status === "connected" || status === "disabled";
  const account = ACCOUNT_STATUS[status ?? "none"];
  return (
    <section aria-labelledby="payments-title" className="ming-section">
      <div className="ming-stack ming-stack--tight">
        <h2 className="ming-section__title" id="payments-title">
          {i18n.t("billing___Cobros online")}
        </h2>
        <p className="ming-section__description">
          {i18n.t("billing___Los pagos online llegan directamente a tu cuenta de Stripe.")}
        </p>
      </div>
      {controller.checking ? (
        <InlineMessage
          message={i18n.t("billing___Stripe activa la cuenta en unos segundos. Esta página se actualiza sola.")}
          title={i18n.t("billing___Comprobando con Stripe")}
          tone="info"
        />
      ) : null}
      <ul className="ming-setting-list">
        <li className="ming-setting">
          <div className="ming-setting__copy">
            <div className="ming-cluster">
              <span id="stripe-account-label">{i18n.t("billing___Cuenta de Stripe")}</span>
              <Badge tone={account.tone}>{account.label}</Badge>
            </div>
            <p className="ming-setting__description">{account.description}</p>
          </div>
          {hasAccount ? (
            <Button
              nativeButton={false}
              render={<a href={STRIPE_DASHBOARD_URL} rel={"noreferrer"} target={"_blank"} />}
              variant={"secondary"}
            >
              {i18n.t("billing___Abrir Stripe ↗")}
            </Button>
          ) : (
            <Button
              aria-describedby="stripe-account-label"
              disabled={controller.busy || controller.checking}
              onClick={controller.connect}
              variant={"primary"}
            >
              {status === "pending" ? i18n.t("billing___Continuar en Stripe") : i18n.t("billing___Conectar Stripe")}
            </Button>
          )}
        </li>
      </ul>
    </section>
  );
}
function planActionLabel(planCode: PlanCode, subscribed: boolean): string {
  if (planCode === "basic") {
    return subscribed ? i18n.t("billing___Pasar al plan Básico gratuito") : i18n.t("billing___Activar el plan Básico");
  }
  const plan = PLAN_LABELS[planCode];
  return subscribed
    ? i18n.t("billing___Cambiar a {{plan}}", { plan })
    : i18n.t("billing___Suscribir {{plan}}", { plan });
}

// Placeholder until the real sales line exists; same number as the landing's Venezuelan WhatsApp.
const SALES_WHATSAPP = "34624946046";
const trialLabel = i18n.t("billing___Probar {{plan}} 14 días", { plan: PLAN_LABELS.business });
const dateFormat = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "long", year: "numeric" });

function whatsappActivationUrl(restaurantName: string): string {
  const text = i18n.t("billing___Hola, quiero activar el plan de {{restaurant}} en QMenut.", {
    restaurant: restaurantName,
  });
  return `https://wa.me/${SALES_WHATSAPP}?text=${encodeURIComponent(text)}`;
}

function BillingBranches() {
  const controller = useBillingController();
  const { overview } = controller;
  // Basic is a single-location plan; the API refuses it too.
  const multiBranch = overview.branches.length > 1;
  // Stripe does not serve Venezuela: the team activates the plan after a direct payment.
  const paysTeam = overview.countryCode === "VEN";
  const currency = paysTeam ? "$" : "€";
  return (
    <section aria-labelledby="plan-title" className="ming-section">
      <div className="ming-stack ming-stack--tight">
        <h2 className="ming-section__title" id="plan-title">
          {i18n.t("billing___Plan")}
        </h2>
        {multiBranch ? (
          <p className="ming-section__description">
            {i18n.t("billing___Con varias sucursales, cada una necesita el plan Business.")}
          </p>
        ) : null}
        {paysTeam ? (
          <p className="ming-section__description">
            {i18n.t("billing___En Venezuela activamos tu plan por WhatsApp: Zelle, Binance o Pago Móvil.")}
          </p>
        ) : null}
      </div>
      {overview.founderSlotsLeft > 0 ? (
        <InlineMessage
          message={i18n.t("billing___Business a {{price}} al mes el primer año. Quedan {{count}} de 100 plazas.", {
            price: `39 ${currency}`,
            count: overview.founderSlotsLeft,
          })}
          title={i18n.t("billing___Precio founder")}
          tone="info"
        />
      ) : null}
      <ul className="ming-setting-list">
        {overview.branches.map((branch) => (
          <BranchRow
            branch={branch}
            controller={controller}
            key={branch.branchId}
            multiBranch={multiBranch}
            paysTeam={paysTeam}
          />
        ))}
      </ul>
    </section>
  );
}

type BillingController = ReturnType<typeof useBillingController>;
type Branch = BillingController["overview"]["branches"][number];

function branchBadge(branch: Branch, free: boolean): { label: string; tone: Tone } {
  if (free && branch.isActive) return { label: i18n.t("billing___Gratis"), tone: "neutral" };
  if (!branch.status) return { label: i18n.t("billing___Sin suscripción"), tone: "neutral" };
  return SUBSCRIPTION_STATUS[branch.status] ?? { label: branch.status, tone: "neutral" };
}

function branchDetails(branch: Branch, { free, subscribed }: { free: boolean; subscribed: boolean }): string {
  const details = [i18n.t("billing___Plan {{plan}}", { plan: PLAN_LABELS[branch.planCode] })];
  if (!free && branch.currentPeriodEnd) {
    const date = dateFormat.format(branch.currentPeriodEnd);
    details.push(
      subscribed && !branch.cancelAtPeriodEnd
        ? i18n.t("billing___Se renueva el {{date}}", { date })
        : i18n.t("billing___Hasta el {{date}}", { date }),
    );
  }
  if (branch.cancelAtPeriodEnd) details.push(i18n.t("billing___Cancelación programada"));
  return details.join(" · ");
}

function BranchRow({
  branch,
  controller,
  multiBranch,
  paysTeam,
}: {
  branch: Branch;
  controller: BillingController;
  multiBranch: boolean;
  paysTeam: boolean;
}) {
  const subscribed = branch.hasStripeSubscription && branch.status !== "canceled";
  const free = branch.planCode === "basic" && !subscribed;
  const canChooseBasic =
    !multiBranch &&
    (subscribed ? !branch.cancelAtPeriodEnd : !branch.isActive && (free || branch.status === "canceled"));
  const planChoices = PLAN_CODES.filter((planCode) =>
    planCode === "basic" ? canChooseBasic : !paysTeam && (!subscribed || branch.planCode !== "business"),
  );
  // Same rule as the API: a branch that had a Stripe subscription or an end date already had its free days.
  const canTry = branch.planCode === "basic" && !branch.hasStripeSubscription && branch.currentPeriodEnd === null;
  const badge = branchBadge(branch, free);
  // One primary per region: with several branches every row's action is secondary.
  const primary = !multiBranch;
  return (
    <li className="ming-setting">
      <div className="ming-setting__copy">
        <div className="ming-cluster">
          <span>{branch.branchName}</span>
          <Badge tone={badge.tone}>{badge.label}</Badge>
        </div>
        <p className="ming-setting__description">{branchDetails(branch, { free, subscribed })}</p>
      </div>
      <div className="ming-cluster ming-cluster--end">
        {subscribed ? (
          <Button
            aria-label={i18n.t("billing___Gestionar {{branch}} en Stripe", { branch: branch.branchName })}
            disabled={controller.busy}
            onClick={controller.openPortal}
            variant={"ghost"}
          >
            {i18n.t("billing___Gestionar en Stripe")}
          </Button>
        ) : null}
        {canTry ? (
          <Button
            aria-label={i18n.t("billing___{{plan}} para {{branch}}", { plan: trialLabel, branch: branch.branchName })}
            disabled={controller.busy}
            onClick={() => controller.startTrial(branch.branchId)}
            variant={"secondary"}
          >
            {trialLabel}
          </Button>
        ) : null}
        {paysTeam ? (
          <a
            className={buttonVariants({ variant: primary ? "primary" : "secondary" })}
            href={whatsappActivationUrl(branch.branchName)}
            rel="noreferrer"
            target="_blank"
          >
            {i18n.t("billing___Activar Business por WhatsApp")}
          </a>
        ) : null}
        {planChoices.map((planCode) => {
          const label = planActionLabel(planCode, subscribed);
          return (
            <Button
              aria-label={i18n.t("billing___{{plan}} para {{branch}}", { plan: label, branch: branch.branchName })}
              disabled={controller.busy}
              key={planCode}
              onClick={() =>
                subscribed
                  ? controller.changePlan(branch.branchId, planCode)
                  : controller.subscribe(branch.branchId, planCode)
              }
              variant={planCode === "business" && primary ? "primary" : "secondary"}
            >
              {label}
            </Button>
          );
        })}
      </div>
    </li>
  );
}
