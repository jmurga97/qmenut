import { createFileRoute } from "@tanstack/react-router";

import { resolveSsrTenantHost } from "~/server/tenant-host";

async function isIndexingAllowed(): Promise<boolean> {
  if (!import.meta.env.SSR) {
    return false;
  }

  const { env } = await import("cloudflare:workers");
  return env.ALLOW_INDEXING === "true";
}

export const Route = createFileRoute("/robots.txt")({
  server: {
    handlers: {
      GET: async () => {
        if (!(await isIndexingAllowed())) {
          return new Response("User-agent: *\nDisallow: /\n", {
            headers: { "content-type": "text/plain; charset=utf-8" },
          });
        }

        const host = resolveSsrTenantHost();

        if (!host) {
          return new Response("User-agent: *\nDisallow:\n", {
            headers: { "content-type": "text/plain; charset=utf-8" },
          });
        }

        const body = `User-agent: *\nAllow: /\nDisallow: /_server/\nDisallow: /offline\nSitemap: https://${host}/sitemap.xml\n`;

        return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8" } });
      },
    },
  },
});
