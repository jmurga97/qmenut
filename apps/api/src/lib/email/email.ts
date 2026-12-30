import type { RuntimeEnv } from "../../config/env/schema";

/** One piece of the card, in both formats every email carries. */
export interface EmailPart {
  html: string;
  text: string;
}

export interface Email {
  subject: string;
  html: string;
  text: string;
}

const FROM = { email: "noreply@info.qmenut.app", name: "QMenut" };

// Ming light tokens as inline values: email clients support neither CSS variables nor reliable stylesheets.
const INK = "#1a1a1a";
const MUTED = "#666666";
const LINE = "1px solid #e2e2e2";
const SANS = "font-family:Geist,Arial,Helvetica,sans-serif";
const MONO = "font-family:Geist Mono,Courier New,monospace";
const CAPS = `${MONO};color:${MUTED};font-size:11px;font-weight:500;letter-spacing:0.08em;line-height:16px;text-transform:uppercase`;
const COPY = `${SANS};color:${INK};font-size:15px;line-height:24px`;
const TABLE = 'role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"';

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const p = (style: string, value: string) => `<p style="${style}">${escapeHtml(value)}</p>`;

export function paragraph(text: string): EmailPart {
  return { html: p(`${COPY};margin:0 0 16px`, text), text };
}

export function note(text: string): EmailPart {
  return { html: p(`${SANS};color:${MUTED};font-size:13px;line-height:20px;margin:0 0 8px`, text), text };
}

export function label(text: string): EmailPart {
  return { html: p(`${CAPS};margin:16px 0 4px`, text), text };
}

export function row(name: string, value: string): EmailPart {
  const html = `<div style="border-bottom:${LINE};margin:0 0 16px;padding:0 0 8px">${label(name).html}${p(`${COPY};margin:0`, value)}</div>`;
  return { html, text: `${name}: ${value}` };
}

export function code(name: string, value: string): EmailPart {
  const digits = `${MONO};color:${INK};font-size:28px;font-weight:500;letter-spacing:0.08em;line-height:36px;margin:0`;
  const box = `background-color:#f5f5f5;border:${LINE};border-radius:4px;margin:0 0 24px;padding:24px;text-align:center`;
  return { html: `<div style="${box}">${p(`${CAPS};margin:0 0 16px`, name)}${p(digits, value)}</div>`, text: value };
}

export function button(text: string, url: string): EmailPart {
  const link = `${MONO};border:1px solid #000000;border-radius:2px;color:#ffffff;display:inline-block;font-size:12px;font-weight:500;letter-spacing:0.06em;line-height:16px;padding:12px 16px;text-decoration:none;text-transform:uppercase`;
  // The cell repeats colour and padding for Outlook, which ignores both on a link.
  const cell = `<td bgcolor="#000000" style="border-radius:2px;mso-padding-alt:12px 16px"><a href="${escapeHtml(url)}" style="${link}">${escapeHtml(text)}</a></td>`;
  return {
    html: `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px"><tr>${cell}</tr></table>`,
    text: `${text}: ${url}`,
  };
}

export const divider: EmailPart = {
  html: `<hr style="border:none;border-top:${LINE};margin:24px 0">`,
  text: "---",
};

/** The one QMenut email frame: a light card with an eyebrow, a heading and whatever parts the email needs. */
export function renderEmail({
  subject,
  heading,
  eyebrow,
  parts,
  footer = "[ QMenut ]",
  preview = heading,
  lang = "es",
}: {
  subject: string;
  heading: string;
  eyebrow: string;
  parts: EmailPart[];
  footer?: string;
  /** Inbox preview line. */
  preview?: string;
  lang?: "es" | "en";
}): Email {
  const title = `<h1 style="${SANS};color:${INK};font-size:24px;font-weight:500;letter-spacing:-0.02em;line-height:29px;margin:0 0 8px">${escapeHtml(heading)}</h1>`;
  const body = parts.map((part) => part.html).join("");
  const html = [
    `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">`,
    '<meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light">',
    `<meta name="supported-color-schemes" content="light"><title>${escapeHtml(subject)}</title></head>`,
    `<body style="background-color:#f5f5f5;color-scheme:light;margin:0">`,
    `<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(preview)}</div>`,
    `<table ${TABLE} bgcolor="#f5f5f5"><tr><td align="center" style="padding:40px 16px 32px">`,
    `<table ${TABLE} style="max-width:560px;text-align:left"><tr>`,
    `<td bgcolor="#ffffff" style="border:${LINE};border-radius:4px;padding:24px">`,
    `${p(`${CAPS};margin:0 0 24px`, eyebrow)}${title}${body}</td></tr>`,
    `<tr><td>${p(`${CAPS};margin:24px 0 0`, footer)}</td></tr></table></td></tr></table></body></html>`,
  ].join("");

  return { subject, html, text: [heading, ...parts.map((part) => part.text), footer].join("\n\n") };
}

/** Throws when Cloudflare refuses the email. Under `wrangler dev` the binding only writes it to disk. */
export async function sendEmail(env: RuntimeEnv, { to, subject, html, text }: Email & { to: string }): Promise<void> {
  // Restaurant names reach some subjects, and a line break there would start a new header.
  await env.SEND_EMAIL.send({ from: FROM, to, subject: subject.replaceAll(/\s+/g, " "), html, text });
}
