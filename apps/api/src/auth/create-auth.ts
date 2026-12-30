import { createAuth as createEmailOtpAuth, FIXED_OTP_WILDCARD } from "@qmenut/auth";
import { OTP_EXPIRES_IN_LABEL } from "@qmenut/auth/store";
import * as schema from "@qmenut/db/schema";

import { otpEmail } from "../lib/email/account-emails";
import { sendEmail } from "../lib/email/email";

import type { RuntimeEnv } from "../config/env/schema";
import type { DrizzleDb } from "@qmenut/db/client";

interface CreateAuthInput {
  db: DrizzleDb;
  env: RuntimeEnv;
  allowSignUp?: boolean;
}

const DEVELOPMENT_OTP = "000000";

const usesDevelopmentOtp = (env: RuntimeEnv): boolean =>
  env.DEV_FIXED_OTP === "true" && (env.NODE_ENV === "development" || env.NODE_ENV === "test");

const sendOtp = (env: RuntimeEnv, { email, otp }: { email: string; otp: string }) =>
  sendEmail(env, { to: email, ...otpEmail({ otp, expiresIn: OTP_EXPIRES_IN_LABEL }) });

export function createAuth({ db, env, allowSignUp }: CreateAuthInput) {
  const fixedOtpAccounts = usesDevelopmentOtp(env) ? [{ email: FIXED_OTP_WILDCARD, otp: DEVELOPMENT_OTP }] : undefined;

  return createEmailOtpAuth({
    db,
    schema,
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: env.ALLOWED_ORIGINS,
    emailOtpSender: (payload) => sendOtp(env, payload),
    fixedOtpAccounts,
    allowSignUp,
  });
}

/** Sign-up code for an email with no user yet; Better Auth's own send endpoint refuses those. */
export async function sendSignupCode({ db, env, email }: CreateAuthInput & { email: string }): Promise<void> {
  const otp = await createAuth({ db, env }).api.createVerificationOTP({ body: { email, type: "sign-in" } });
  if (usesDevelopmentOtp(env)) return;
  await sendOtp(env, { email, otp });
}

export type { Auth } from "@qmenut/auth";
