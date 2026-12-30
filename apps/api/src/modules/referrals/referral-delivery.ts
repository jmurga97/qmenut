import * as Sentry from "@sentry/cloudflare";
import { TRPCError } from "@trpc/server";

import { referralAccessEmail } from "../../lib/email/account-emails";
import { sendEmail } from "../../lib/email/email";

import type { RuntimeEnv } from "../../config/env/schema";

interface AccessLinkInput {
  env: RuntimeEnv;
  to: string;
  purpose: "verify" | "access";
  url: string;
}

/** Transactional link email. Throws so the visitor can retry. */
export async function sendAccessLink({ env, to, purpose, url }: AccessLinkInput): Promise<void> {
  if (env.REFERRAL_DELIVERY === "simulate") {
    console.log("[referrals] simulated email", { purpose, url });
    return;
  }

  try {
    await sendEmail(env, { to, ...referralAccessEmail({ purpose, url }) });
  } catch (error) {
    Sentry.captureException(error, { tags: { module: "referrals" } });
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "No pudimos enviar el correo. Inténtalo de nuevo." });
  }
}
