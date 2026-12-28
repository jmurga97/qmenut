// Installs LitElement hydration support before any route can import @qmenut/ui components.
import "@lit-labs/ssr-react/enable-lit-ssr.js";

import { StartClient } from "@tanstack/react-start/client";
import { StrictMode, startTransition } from "react";
import { hydrateRoot } from "react-dom/client";

import { registerServiceWorker } from "~/app/register-sw";
import { initInstallPromptCapture } from "~/features/install/use-install-prompt";
import { isDevelopmentMenuHost, isLocalMenuHost } from "~/lib/env";

const sentryDsn = import.meta.env.VITE_SENTRY_DSN;
const sentryEnabled = Boolean(sentryDsn) && !isLocalMenuHost(window.location.hostname);

const MAX_EARLY_SENTRY_ERRORS = 20;
const earlySentryErrors: unknown[] = [];

function queueEarlyError(error: unknown): void {
  if (earlySentryErrors.length < MAX_EARLY_SENTRY_ERRORS) {
    earlySentryErrors.push(error);
  }
}

function handleEarlyWindowError(event: ErrorEvent): void {
  queueEarlyError(event.error ?? event.message);
}

function handleEarlyUnhandledRejection(event: PromiseRejectionEvent): void {
  queueEarlyError(event.reason);
}

function stopEarlyErrorCapture(): void {
  window.removeEventListener("error", handleEarlyWindowError);
  window.removeEventListener("unhandledrejection", handleEarlyUnhandledRejection);
}

function scheduleSentryLoad(): void {
  if (!sentryEnabled || !sentryDsn) return;

  const load = async () => {
    const Sentry = await import("@sentry/react");

    Sentry.init({
      dsn: sentryDsn,
      environment: isDevelopmentMenuHost(window.location.hostname) ? "development" : "production",
      dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: {
          request: { deny: ["forwarded", "-ip", "remote-", "via", "-user"] },
          response: { deny: ["forwarded", "-ip", "remote-", "via", "-user"] },
        },
        httpBodies: [],
        urlQueryParams: { deny: ["forwarded", "-ip", "remote-", "via", "-user"] },
        genAI: { inputs: false, outputs: false },
        databaseQueryData: false,
        queues: false,
        graphQL: { document: false, variables: false },
      },
      tracesSampleRate: 0,
    });

    const queuedErrors = [...earlySentryErrors];
    earlySentryErrors.length = 0;

    for (const error of queuedErrors) {
      Sentry.captureException(error);
    }

    stopEarlyErrorCapture();
  };

  const startLoad = () => {
    void load().catch(() => {
      stopEarlyErrorCapture();
      earlySentryErrors.length = 0;
    });
  };

  if ("requestIdleCallback" in window) {
    window.requestIdleCallback(startLoad, { timeout: 5000 });
  } else {
    setTimeout(startLoad, 1500);
  }
}

if (sentryEnabled) {
  window.addEventListener("error", handleEarlyWindowError);
  window.addEventListener("unhandledrejection", handleEarlyUnhandledRejection);
}

// Must run before hydration: `beforeinstallprompt` fires once, and often before React mounts.
initInstallPromptCapture();

startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <StartClient />
    </StrictMode>,
  );

  scheduleSentryLoad();
});

registerServiceWorker();
