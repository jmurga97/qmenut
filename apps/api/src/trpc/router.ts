import { authRouter } from "./routers/auth";
import { healthRouter } from "./routers/health";
import { router } from "./trpc";
import { adminAnalyticsRouter } from "../modules/admin-analytics/admin-analytics.router";
import { adminBranchesRouter } from "../modules/admin-branches/admin-branches.router";
import { adminExchangeRatesRouter } from "../modules/admin-exchange-rates/admin-exchange-rates.router";
import { adminImagesRouter } from "../modules/admin-images/admin-images.router";
import { adminLoyaltyRouter } from "../modules/admin-loyalty/admin-loyalty.router";
import { adminMenuRouter } from "../modules/admin-menu/admin-menu.router";
import { adminMessagingRouter } from "../modules/admin-messaging/admin-messaging.router";
import { adminPromotionsRouter } from "../modules/admin-promotions/admin-promotions.router";
import { adminReservationsRouter } from "../modules/admin-reservations/admin-reservations.router";
import { adminTenantRouter } from "../modules/admin-tenant/admin-tenant.router";
import { adminTranslationsRouter } from "../modules/admin-translations/admin-translations.router";
import { adminUsersRouter } from "../modules/admin-users/admin-users.router";
import { billingRouter } from "../modules/billing/billing.router";
import { adminClubRouter, clubRouter } from "../modules/club/club.router";
import { labRouter } from "../modules/lab/lab.router";
import { loyaltyRouter } from "../modules/loyalty/loyalty.router";
import { notificationsRouter } from "../modules/notifications/notifications.router";
import { orderingRouter, adminOrderingRouter } from "../modules/ordering/ordering.router";
import { paymentsRouter } from "../modules/payments/payments.router";
import { publicMenuRouter } from "../modules/public-menu/public-menu.router";
import { referralsRouter } from "../modules/referrals/referrals.router";
import { reservationsRouter } from "../modules/reservations/reservations.router";
import { onboardingRouter } from "../modules/signup/onboarding.router";
import { signupRouter } from "../modules/signup/signup.router";
import { standsRouter } from "../modules/stands/stands.router";
import { themeRouter } from "../modules/theme/theme.router";

export const appRouter = router({
  auth: authRouter,
  health: healthRouter,
  menu: publicMenuRouter,
  ordering: orderingRouter,
  loyalty: loyaltyRouter,
  club: clubRouter,
  reservations: reservationsRouter,
  // QMenut staff only (Cloudflare Access); restaurant memberships grant nothing here.
  lab: labRouter,
  referrals: referralsRouter,
  // Self-serve demos from the landing.
  signup: signupRouter,
  onboarding: onboardingRouter,
  // Called by the landing for qmenut.app/s/<code>.
  stands: standsRouter,
  admin: router({
    analytics: adminAnalyticsRouter,
    tenant: adminTenantRouter,
    menu: adminMenuRouter,
    ordering: adminOrderingRouter,
    branches: adminBranchesRouter,
    exchangeRates: adminExchangeRatesRouter,
    images: adminImagesRouter,
    promotions: adminPromotionsRouter,
    theme: themeRouter,
    billing: billingRouter,
    payments: paymentsRouter,
    loyalty: adminLoyaltyRouter,
    club: adminClubRouter,
    reservations: adminReservationsRouter,
    notifications: notificationsRouter,
    languages: adminTranslationsRouter.languages,
    translations: adminTranslationsRouter.translations,
    users: adminUsersRouter,
    messaging: adminMessagingRouter,
  }),
});

export type AppRouter = typeof appRouter;
