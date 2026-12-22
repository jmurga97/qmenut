import type { TFunction } from "i18next";

export function getStandardHeaderCopy(routeId: string | undefined, t: TFunction) {
  switch (routeId) {
    case "/{-$locale}/destacados":
      return { subtitle: t("destacados.page.subtitle"), title: t("destacados.page.title") };
    case "/{-$locale}/contacto":
      return { subtitle: t("contact.page.subtitle"), title: t("contact.page.title") };
    case "/{-$locale}/puntos":
      return { subtitle: t("loyalty.page.subtitle"), title: t("loyalty.page.title") };
    case "/{-$locale}/reservar":
      return { subtitle: t("reservations.page.subtitle"), title: t("reservations.page.title") };
    case "/{-$locale}/aviso-legal":
      return { subtitle: t("legal.legalNotice.subtitle"), title: t("legal.legalNotice.title") };
    case "/{-$locale}/privacidad":
      return { subtitle: t("legal.privacy.subtitle"), title: t("legal.privacy.title") };
    case "/{-$locale}/pedido/":
      return { subtitle: "", title: t("order.view") };
    case "/{-$locale}/pedido/$token":
    case "/{-$locale}/pedido/pago-simulado":
      return { subtitle: "", title: t("order.order") };
    case "/{-$locale}/club/":
    case "/{-$locale}/club/pase":
    case "/{-$locale}/club/condiciones":
      return { subtitle: "", title: t("club.title") };
    case "/{-$locale}/offline":
      return { subtitle: "", title: t("offline.title") };
    // oxlint-disable-next-line unicorn/no-useless-switch-case -- keeps `undefined` visible for switch-exhaustiveness-check.
    case undefined:
    default:
      return { subtitle: "", title: t("common.navigation.menu") };
  }
}
