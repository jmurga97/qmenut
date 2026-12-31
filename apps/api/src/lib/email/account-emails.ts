import { button, code, divider, label, note, paragraph, renderEmail, row } from "./email";

import type { Email } from "./email";

/** Emails to owners, staff and the QMenut team. Spanish only, like the admin. */

export function otpEmail({ otp, expiresIn }: { otp: string; expiresIn: string }): Email {
  return renderEmail({
    subject: "Tu código de acceso a QMenut",
    preview: `Tu código de acceso a QMenut: ${otp}`,
    eyebrow: "QMenut / Acceso",
    heading: "Código de acceso",
    parts: [
      paragraph("Usa este código para acceder a tu cuenta de QMenut. No lo compartas con nadie."),
      code("Código de un solo uso", otp),
      row("Expira en", expiresIn),
      note("Si no has solicitado este código, puedes ignorar este email."),
    ],
    footer: "[ QMenut ] Seguridad de QMenut",
  });
}

export function userInviteEmail(data: { userName: string; restaurantName: string; panelUrl: string }): Email {
  return renderEmail({
    subject: "Tu acceso al panel de QMenut",
    preview: "Tu acceso al panel de QMenut",
    eyebrow: "QMenut / Acceso de equipo",
    heading: "Ya tienes acceso a QMenut",
    parts: [
      paragraph(`Hola ${data.userName},`),
      paragraph(`Te han añadido al panel del restaurante ${data.restaurantName}.`),
      button("Abrir panel de QMenut", data.panelUrl),
      divider,
      paragraph("Para entrar, solicita un código de un solo uso con tu correo. En QMenut no necesitas contraseña."),
    ],
    footer: "[ QMenut ] Acceso de equipo QMenut",
  });
}

export function welcomeEmail(data: {
  ownerName: string;
  restaurantName: string;
  webUrl: string;
  adminUrl: string;
}): Email {
  return renderEmail({
    subject: "Bienvenido a QMenut",
    preview: "Tu carta en QMenut ya está creada",
    eyebrow: `QMenut / ${data.restaurantName}`,
    heading: "Bienvenido a QMenut",
    parts: [
      paragraph(`Hola ${data.ownerName}, tu carta ya tiene dirección. Está vacía hasta que cargues tus platos.`),
      row("Tu web", data.webUrl),
      paragraph(
        "Este es tu acceso al panel, donde cargas la carta, tu logo y tu foto de portada. Guarda este correo para volver.",
      ),
      button("Abrir el panel", data.adminUrl),
      paragraph(
        "No hay contraseña: para entrar escribe este correo y te enviamos un código de 6 dígitos. Cada vez que entres desde un dispositivo nuevo te llegará uno.",
      ),
      paragraph(
        "Tu plan es Basic, gratuito. Si quieres fotos de platos, promociones, tus colores o tu propio dominio, puedes probar Business 14 días gratis desde Facturación.",
      ),
    ],
  });
}

/** Internal notice to the QMenut team for every self-serve sign-up. */
export function signupAlertEmail(data: {
  restaurantName: string;
  ownerName: string;
  email: string;
  phone: string;
  countryCode: string;
  webUrl: string;
}): Email {
  return renderEmail({
    subject: "Nueva alta en QMenut",
    preview: `Nueva alta: ${data.restaurantName}`,
    eyebrow: "QMenut / Nueva alta",
    heading: data.restaurantName,
    parts: [
      paragraph([data.ownerName, data.email, data.phone, data.countryCode].join(" · ")),
      button("Ver la carta", data.webUrl),
    ],
  });
}

export function demoClaimedWelcomeEmail(data: {
  ownerName: string;
  restaurantName: string;
  webUrl: string;
  adminUrl: string;
  trialDays: number;
}): Email {
  return renderEmail({
    subject: "Tu carta en QMenut ya está lista",
    preview: `La carta de ${data.restaurantName} ya está activa`,
    eyebrow: `QMenut / ${data.restaurantName}`,
    heading: "Tu carta ya está lista",
    parts: [
      paragraph(
        `Hola ${data.ownerName}, ya hemos conectado la demostración que preparamos para ${data.restaurantName} a tu cuenta.`,
      ),
      row("Tu web", data.webUrl),
      paragraph(
        "Desde el panel puedes revisar tus datos de contacto, editar platos y precios o cambiar el diseño cuando quieras. Guarda este correo para volver.",
      ),
      button("Abrir el panel", data.adminUrl),
      paragraph(
        "No hay contraseña: para entrar escribe este correo y te enviamos un código de 6 dígitos. Cada vez que entres desde un dispositivo nuevo te llegará uno.",
      ),
      paragraph(
        `Empiezas con ${data.trialDays} días gratis de QMenut Business para que tu web se vea exactamente como en la demostración. Cuando terminen, tu carta sigue publicada gratis en Basic y no se borra nada.`,
      ),
    ],
  });
}

/** Internal notice to the QMenut team when an outreach `.dev` demo is claimed through `/empezar`. */
export function demoClaimedAlertEmail(data: {
  restaurantName: string;
  ownerName: string;
  email: string;
  phone: string;
  countryCode: string;
  previousHost: string;
  host: string;
  webUrl: string;
  stands: { code: number; opens: number }[];
}): Email {
  const standSummary =
    data.stands.length > 0
      ? data.stands.map((stand) => `#${String(stand.code).padStart(3, "0")} (${stand.opens} aperturas)`).join(", ")
      : "Sin soporte asignado";

  return renderEmail({
    subject: `Demo reclamada: ${data.restaurantName}`,
    preview: `${data.restaurantName} reclamó su demo (${data.ownerName})`,
    eyebrow: "QMenut / Demo reclamada",
    heading: data.restaurantName,
    parts: [
      paragraph([data.ownerName, data.email, data.phone, data.countryCode].join(" · ")),
      row("Demo", `${data.previousHost} → ${data.host}`),
      row("Plan", "Prueba Business (14 días)"),
      row("Soporte NFC", standSummary),
      button("Ver la carta", data.webUrl),
    ],
  });
}

interface OnboardingData {
  label: string;
  url: string;
}

export function onboardingInviteEmail(data: OnboardingData): Email {
  return renderEmail({
    subject: "Completa los datos de tu restaurante",
    eyebrow: `QMenut / ${data.label}`,
    heading: "Completa los datos de tu restaurante",
    parts: [
      paragraph(
        "Rellena esta ficha para que podamos preparar tu web. Puedes volver al enlace para corregirla hasta que publiquemos el restaurante.",
      ),
      button("Rellenar ficha", data.url),
    ],
  });
}

export function onboardingSubmittedEmail(data: OnboardingData): Email {
  return renderEmail({
    subject: "Ficha de alta recibida",
    eyebrow: `QMenut / ${data.label}`,
    heading: "Ficha de alta recibida",
    parts: [paragraph(`La ficha de ${data.label} está lista para revisar en Lab.`), button("Abrir Lab", data.url)],
  });
}

const referralAccess = {
  verify: {
    subject: "Confirma tu correo para QMenut Referidos",
    heading: "Confirma tu correo",
    body: "Toca el botón para confirmar tu correo y registrar el restaurante que nos presentaste. El enlace vence en 24 horas y solo funciona una vez.",
    button: "Confirmar y entrar",
  },
  access: {
    subject: "Tu enlace de acceso a QMenut Referidos",
    heading: "Tu enlace de acceso",
    body: "Toca el botón para ver tus referidos. El enlace vence en 1 hora y solo funciona una vez.",
    button: "Ver mis referidos",
  },
} as const;

export function referralAccessEmail({ purpose, url }: { purpose: keyof typeof referralAccess; url: string }): Email {
  const copy = referralAccess[purpose];
  return renderEmail({
    subject: copy.subject,
    preview: copy.subject,
    eyebrow: "QMenut / Referidos",
    heading: copy.heading,
    parts: [
      paragraph(copy.body),
      button(copy.button, url),
      divider,
      note("Si no lo pediste, ignora este correo: nadie entra sin este enlace."),
    ],
    footer: "[ QMenut ] Referidos",
  });
}

export type PlanNoticeKind = "trial-ending" | "trial-ended" | "plan-ending" | "plan-ended";

interface PlanNoticeData {
  kind: PlanNoticeKind;
  restaurantName: string;
  ownerName: string;
  daysLeft: number;
  /** A single-branch restaurant falls back to free Basic and stays online; otherwise it goes dark. */
  menuOnline: boolean;
  panelUrl: string;
}

const PAUSED = "las fotos de platos, los idiomas, las promociones y el resto de funciones de Business quedan en pausa";

// Figures from the landing (docs/sales/landing-content.md); keep them in step with it.
const WHY = [
  "El 83% de los clientes revisa el menú antes de salir, y la mitad elige ahí su plato.",
  "El 77% visita la web del restaurante antes de decidir dónde ir.",
  "El 31% descarta un restaurante cuya web parece desactualizada.",
];

function planNoticeCopy({ kind, restaurantName: name, daysLeft, menuOnline }: PlanNoticeData) {
  switch (kind) {
    case "trial-ending":
      return {
        subject: `Te quedan ${daysLeft} días de prueba en QMenut`,
        heading: `A tu prueba le quedan ${daysLeft} días`,
        body: menuOnline
          ? `Cuando termine, la web de ${name} sigue publicada con el plan Basic gratis, pero ${PAUSED}. Activa tu plan y todo se queda como está.`
          : `La web de ${name} sigue publicada hasta que termine la prueba. Activa tu plan y no se apaga: todo lo que has cargado se queda como está.`,
      };
    case "trial-ended":
      return {
        subject: "Tu prueba de QMenut ha terminado",
        heading: "Tu prueba ha terminado",
        body: menuOnline
          ? `La web de ${name} sigue publicada con el plan Basic gratis, pero ${PAUSED} hasta que actives tu plan. No hemos borrado nada.`
          : `La web de ${name} ya no está publicada. No hemos borrado nada: en cuanto actives tu plan, vuelve tal cual estaba.`,
      };
    case "plan-ending":
      return {
        subject: `Tu plan de QMenut vence en ${daysLeft} días`,
        heading: `Tu plan vence en ${daysLeft} días`,
        body: menuOnline
          ? `Renueva el plan de ${name} para no perder nada: si vence, tu web sigue publicada con el plan Basic gratis, pero ${PAUSED}.`
          : `Renueva el plan de ${name} para que tu web siga publicada sin interrupciones.`,
      };
    case "plan-ended":
      return {
        subject: "Tu plan de QMenut ha vencido",
        heading: "Tu plan ha vencido",
        body: menuOnline
          ? `La web de ${name} sigue publicada con el plan Basic gratis, pero ${PAUSED} hasta que renueves. No hemos borrado nada.`
          : `La web de ${name} ya no está publicada. No hemos borrado nada: al renovar, vuelve tal cual estaba.`,
      };
  }
}

export function planNoticeEmail(data: PlanNoticeData): Email {
  const { subject, heading, body } = planNoticeCopy(data);
  return renderEmail({
    subject,
    eyebrow: `QMenut / ${data.restaurantName}`,
    heading,
    parts: [
      ...(data.ownerName ? [paragraph(`Hola ${data.ownerName},`)] : []),
      paragraph(body),
      button(data.kind.startsWith("trial") ? "Activar mi plan" : "Renovar mi plan", data.panelUrl),
      divider,
      label("Por qué importa tu web"),
      ...WHY.map((reason) => paragraph(reason)),
      note("¿Dudas? Escríbenos por WhatsApp y te ayudamos."),
    ],
  });
}
