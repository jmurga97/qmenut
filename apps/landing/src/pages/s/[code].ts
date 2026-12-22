import { openStand } from "../../lib/api";

import type { APIRoute } from "astro";

/** Printed on the NFC/QR stands, so this address can never change. Unassigned stands open the landing. */
export const GET: APIRoute = async ({ params, url }) => {
  const code = /^\d{3}$/.test(params.code ?? "") ? Number(params.code) : null;
  const destination = code === null ? null : await openStand(code);
  return new Response(null, {
    status: 302,
    headers: {
      Location: destination ?? new URL("/", url).href,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
};

// Link checkers send HEAD, which Astro would answer with GET and count as an opening.
export const HEAD: APIRoute = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
