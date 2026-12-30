import { divider, label, paragraph, renderEmail, row } from "@/lib/email/email";

import type {
  AnalyticsDigestEmailData,
  DigestInsight,
  DigestMetric,
  DigestMetricCode,
  DigestMetricFormat,
} from "./build-digest-email-data";
import type { Email, EmailPart } from "@/lib/email/email";

const metricLabels: Record<DigestMetricCode, string> = {
  contact_actions: "Contactos",
  dish_opens_per_load: "Platos vistos por visita",
  estimated_reward_cost: "Coste estimado de premios",
  loads: "Visitas a la carta",
  loyalty_visits: "Visitas con sello",
  pwa_installs: "Instalaciones de la app",
  promotion_opens: "Aperturas de promociones",
  qr_load_share: "Desde el QR",
  repeat_visit_rate: "Tasa de repetición",
  rewards_validated: "Premios validados",
  standalone_share: "Uso en app instalada",
};

const formatNumber = (value: number, options?: Intl.NumberFormatOptions) =>
  new Intl.NumberFormat("es-ES", options).format(value);

function formatValue(value: number, format: DigestMetricFormat): string {
  switch (format) {
    case "count":
      return formatNumber(Math.round(value));
    case "currency":
      return formatNumber(value / 100, { style: "currency", currency: "EUR" });
    case "multiplier":
      return `${formatNumber(value, { maximumFractionDigits: 2 })}×`;
    case "percent":
      return `${formatNumber(value, { maximumFractionDigits: 1 })}%`;
  }
}

function metricRow({ code, format, value, previousValue }: DigestMetric): EmailPart {
  const current = formatValue(value, format);
  if (previousValue === null) return row(metricLabels[code], `${current} · Sin dato previo`);

  const direction = value > previousValue ? " ▲" : " ▼";
  const trend = previousValue === value ? "" : direction;
  return row(metricLabels[code], `${current}${trend} · Quincena anterior: ${formatValue(previousValue, format)}`);
}

function insightPart({ tone, text }: DigestInsight): EmailPart {
  const [title, color] = tone === "positive" ? ["Positivo", "#0a6f6a"] : ["Revisar", "#8a6100"];
  const html = `<div style="border-left:3px solid ${color};margin:0 0 16px;padding:0 0 0 12px">${label(title).html}${paragraph(text).html}</div>`;
  return { html, text: `${title}: ${text}` };
}

/** Resumen quincenal para propietarios de Business. */
export function digestEmail(data: AnalyticsDigestEmailData): Email {
  return renderEmail({
    subject: "Tu resumen quincenal de QMenut",
    preview: "Tu resumen quincenal de QMenut",
    eyebrow: "QMenut / Resumen quincenal",
    heading: data.restaurantName,
    parts: [
      paragraph(`Datos del periodo ${data.periodStart} → ${data.periodEnd}, comparados con la quincena anterior.`),
      ...data.metrics.map(metricRow),
      ...(data.insights.length > 0 ? [divider, label("Lo que vemos"), ...data.insights.map(insightPart)] : []),
    ],
    footer: "[ QMenut ] Visitas digitales de la carta, no personas únicas",
  });
}
