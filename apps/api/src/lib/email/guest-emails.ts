import { button, divider, note, paragraph, renderEmail, row } from "./email";

import type { Email, EmailPart } from "./email";

/** Emails to diners: English for English locales, Spanish otherwise. */
const langOf = (locale: string) => (/^en(?:[-_]|$)/i.test(locale) ? "en" : "es");

const optionalRow = (name: string, value: string | null): EmailPart[] => (value ? [row(name, value)] : []);

const reservationCopy = {
  es: {
    reservations: "Reservas",
    restaurant: "Restaurante",
    branch: "Local",
    date: "Fecha",
    time: "Hora local del restaurante",
    partySize: "Personas",
    guestName: "Nombre de la reserva",
    contact: "Si necesitas ayuda, contacta con el restaurante:",
    manage: "Ver mi reserva",
    manageHint: "Puedes confirmar tu asistencia o cancelar desde el enlace. Si no confirmas, mantienes tu mesa.",
    booked: { heading: "Reserva hecha", intro: "Tu mesa ya está reservada. Te esperamos en el restaurante." },
    reminder: {
      heading: "Recordatorio de tu reserva",
      intro: "Te recordamos los detalles de tu próxima visita. Tu mesa sigue reservada.",
    },
    cancelled: { heading: "Reserva cancelada", intro: "Tu reserva se ha cancelado." },
  },
  en: {
    reservations: "Reservations",
    restaurant: "Restaurant",
    branch: "Location",
    date: "Date",
    time: "Restaurant local time",
    partySize: "Guests",
    guestName: "Reservation name",
    contact: "If you need help, contact the restaurant:",
    manage: "View my reservation",
    manageHint:
      "Use the link to confirm your attendance or cancel if your plans have changed. You keep your table even if you don't confirm.",
    booked: {
      heading: "Reservation booked",
      intro: "Your table is reserved. We're looking forward to seeing you.",
    },
    reminder: {
      heading: "Your reservation reminder",
      intro: "A reminder of your upcoming visit. Your table is still reserved.",
    },
    cancelled: { heading: "Reservation cancelled", intro: "Your reservation has been cancelled." },
  },
};

export type ReservationEmailKind = "booked" | "reminder" | "cancelled";

export function reservationEmail(
  kind: ReservationEmailKind,
  data: {
    locale: string;
    restaurantName: string;
    branchName: string;
    branchPhone: string | null;
    /** YYYY-MM-DD */
    date: string;
    time: string;
    partySize: number;
    guestName: string | null;
    manageUrl: string | null;
  },
): Email {
  const lang = langOf(data.locale);
  const copy = reservationCopy[lang];
  const { heading, intro } = copy[kind];
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "long", timeZone: "UTC" }).format(
    new Date(`${data.date}T00:00:00Z`),
  );
  const manage = data.manageUrl
    ? [divider, ...(kind === "cancelled" ? [] : [paragraph(copy.manageHint)]), button(copy.manage, data.manageUrl)]
    : [];

  return renderEmail({
    lang,
    subject: heading,
    eyebrow: `QMenut / ${copy.reservations}`,
    heading,
    parts: [
      paragraph(intro),
      row(copy.restaurant, data.restaurantName),
      row(copy.branch, data.branchName),
      row(copy.date, date),
      row(copy.time, data.time),
      row(copy.partySize, String(data.partySize)),
      ...optionalRow(copy.guestName, data.guestName),
      ...(data.branchPhone ? [paragraph(`${copy.contact} ${data.branchPhone}`)] : []),
      ...manage,
    ],
    footer: `[ QMenut ] ${copy.reservations}`,
  });
}

const orderCopy = {
  es: {
    order: "Pedido",
    pickup: "Hora de recogida",
    total: "Total",
    phone: "Teléfono del local",
    view: "Ver mi pedido",
    refunded: "Te devolvemos el importe a tu tarjeta. Puede tardar unos días en aparecer.",
    released: "No se te ha cobrado nada: liberamos la retención de tu tarjeta.",
    reported: "Si ya enviaste el dinero, el local te lo devolverá.",
    received: {
      heading: "Hemos recibido tu pedido",
      intro: "El local tiene que aceptarlo. Sigue el estado en el enlace.",
    },
    "time-changed": {
      heading: "Tu pedido tiene nueva hora",
      intro: "El local ha aceptado tu pedido, pero ha cambiado la hora de recogida.",
    },
    ready: { heading: "Tu pedido está listo", intro: "Ya puedes pasar a recogerlo." },
    rejected: { heading: "El local no ha podido aceptar tu pedido", intro: "Tu pedido no se va a preparar." },
    expired: {
      heading: "Tu pedido ha caducado",
      intro: "El local no ha respondido a tiempo, así que tu pedido no se va a preparar.",
    },
    cancelled: { heading: "Tu pedido se ha cancelado", intro: "Tu pedido no se va a preparar." },
  },
  en: {
    order: "Order",
    pickup: "Pickup time",
    total: "Total",
    phone: "Restaurant phone",
    view: "View my order",
    refunded: "We're refunding your card. It can take a few days to show up.",
    released: "You haven't been charged: we've released the hold on your card.",
    reported: "If you already sent the money, the restaurant will return it.",
    received: {
      heading: "We've received your order",
      intro: "The restaurant still has to accept it. Follow its status from the link.",
    },
    "time-changed": {
      heading: "Your order has a new pickup time",
      intro: "The restaurant accepted your order but changed the pickup time.",
    },
    ready: { heading: "Your order is ready", intro: "You can come and pick it up." },
    rejected: { heading: "The restaurant couldn't accept your order", intro: "Your order won't be prepared." },
    expired: {
      heading: "Your order has expired",
      intro: "The restaurant didn't answer in time, so your order won't be prepared.",
    },
    cancelled: { heading: "Your order was cancelled", intro: "Your order won't be prepared." },
  },
};

export type OrderEmailKind = "received" | "time-changed" | "ready" | "rejected" | "expired" | "cancelled";

export function orderEmail(
  kind: OrderEmailKind,
  data: {
    locale: string;
    branchName: string;
    branchPhone: string | null;
    number: number;
    time: string;
    total: string;
    manageUrl: string;
    /** What happens to the guest's money when the order won't go ahead; null when they had paid nothing. */
    money: "refunded" | "released" | "reported" | null;
  },
): Email {
  const lang = langOf(data.locale);
  const copy = orderCopy[lang];
  const { heading, intro } = copy[kind];
  const closed = kind === "rejected" || kind === "expired" || kind === "cancelled";

  return renderEmail({
    lang,
    subject: `${heading} · ${data.branchName}`,
    eyebrow: data.branchName,
    heading,
    parts: [
      paragraph(intro),
      ...(closed && data.money ? [paragraph(copy[data.money])] : []),
      row(copy.order, `#${data.number}`),
      ...(closed ? [] : [row(copy.pickup, data.time)]),
      row(copy.total, data.total),
      ...optionalRow(copy.phone, data.branchPhone),
      button(copy.view, data.manageUrl),
    ],
  });
}

const clubCopy = {
  es: {
    subject: (restaurant: string) => `Tu pase de ${restaurant}`,
    heading: "Tu pase del club",
    intro: (restaurant: string, plan: string) =>
      `Ya eres socio de ${restaurant} con el plan ${plan}. Abre tu pase en el móvil y canjéalo en el local con el código que te dé el personal.`,
    button: "Abrir mi pase",
    note: "El pase funciona en un dispositivo a la vez: si pides el enlace de nuevo, deja de funcionar en los demás. Puedes cancelar cuando quieras desde el propio pase.",
  },
  en: {
    subject: (restaurant: string) => `Your ${restaurant} pass`,
    heading: "Your club pass",
    intro: (restaurant: string, plan: string) =>
      `You're now a ${restaurant} member on the ${plan} plan. Open your pass on your phone and redeem it at the counter with the code the staff give you.`,
    button: "Open my pass",
    note: "The pass works on one device at a time: asking for the link again signs out the others. You can cancel any time from the pass itself.",
  },
};

export function clubPassEmail(data: {
  locale: string;
  restaurantName: string;
  planName: string;
  /** The token travels in the fragment (#t=…), so it never reaches a server log. */
  passUrl: string;
}): Email {
  const lang = langOf(data.locale);
  const copy = clubCopy[lang];
  return renderEmail({
    lang,
    subject: copy.subject(data.restaurantName),
    eyebrow: data.restaurantName,
    heading: copy.heading,
    parts: [
      paragraph(copy.intro(data.restaurantName, data.planName)),
      button(copy.button, data.passUrl),
      note(copy.note),
    ],
  });
}
