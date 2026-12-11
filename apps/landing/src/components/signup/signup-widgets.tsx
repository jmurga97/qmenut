import { useEffect, useRef } from "react";

import { TURNSTILE_SITE_KEY } from "../../lib/api";

declare global {
  interface Window {
    turnstile?: { render(element: HTMLElement, options: Record<string, unknown>): string };
  }
}

/** Cloudflare Turnstile, loaded only on the account step. A token is single-use: remount for a new one. */
export function Turnstile({ onToken }: { onToken: (patch: { token: string | null }) => void }) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let rendered = false;
    const render = () => {
      if (!container.current || !window.turnstile || rendered) return;
      rendered = true;
      window.turnstile.render(container.current, {
        sitekey: TURNSTILE_SITE_KEY,
        language: "es",
        callback: (token: string) => onToken({ token }),
        "expired-callback": () => onToken({ token: null }),
      });
    };
    if (window.turnstile) {
      render();
      return;
    }
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.addEventListener("load", render);
    document.head.append(script);
  }, [onToken]);
  return <div ref={container} />;
}
