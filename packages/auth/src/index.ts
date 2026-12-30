import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { emailOTP } from "better-auth/plugins";

import { OTP_EXPIRES_IN_SECONDS, OTP_LENGTH, OTP_MAX_ATTEMPTS, SESSION_EXPIRES_IN_SECONDS } from "./store";

export const FIXED_OTP_WILDCARD = "*";

type DrizzleAdapterDatabase = Parameters<typeof drizzleAdapter>[0];

export type AuthSchema = Record<string, unknown>;
export type AuthCookieMode = "same-site" | "cross-site";
export type EmailOtpType = "sign-in" | "email-verification" | "forget-password" | "change-email";

export interface SendEmailOtpPayload {
  email: string;
  otp: string;
  type: EmailOtpType;
}

export type EmailOtpSender = (payload: SendEmailOtpPayload) => Promise<void>;

export interface CreateAuthOptions {
  db: DrizzleAdapterDatabase;
  schema?: AuthSchema;
  secret: string;
  baseURL?: string;
  trustedOrigins?: string[];
  emailOtpSender: EmailOtpSender;
  cookieMode?: AuthCookieMode;
  /** Only the self-serve sign-up instance creates users; the admin login never does. */
  allowSignUp?: boolean;
  fixedOtpAccounts?: readonly {
    email: string;
    otp: string;
  }[];
}

export type Auth = ReturnType<typeof createAuth>;
export type Session = Auth["$Infer"]["Session"];

function getFixedOtp(fixedOtpByEmail: Map<string, string>, email: string): string | undefined {
  return fixedOtpByEmail.get(email.toLowerCase()) ?? fixedOtpByEmail.get(FIXED_OTP_WILDCARD);
}

function getAdvancedCookieOptions(cookieMode: AuthCookieMode) {
  if (cookieMode !== "cross-site") {
    return;
  }

  return {
    defaultCookieAttributes: {
      partitioned: true,
      sameSite: "none" as const,
      secure: true,
    },
    useSecureCookies: true,
  };
}

export function createAuth({
  db,
  schema,
  secret,
  baseURL,
  trustedOrigins,
  emailOtpSender,
  cookieMode = "same-site",
  allowSignUp = false,
  fixedOtpAccounts,
}: CreateAuthOptions) {
  const fixedOtpByEmail = new Map(
    fixedOtpAccounts?.map((account) => [account.email.toLowerCase(), account.otp] as const),
  );

  return betterAuth({
    secret,
    baseURL,
    basePath: "/api/auth",
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema,
      usePlural: true,
    }),
    session: {
      expiresIn: SESSION_EXPIRES_IN_SECONDS,
      additionalFields: {
        activeRestaurantId: {
          type: "string",
          required: false,
          input: false,
        },
      },
    },
    trustedOrigins,
    advanced: getAdvancedCookieOptions(cookieMode),
    plugins: [
      emailOTP({
        disableSignUp: !allowSignUp,
        otpLength: OTP_LENGTH,
        expiresIn: OTP_EXPIRES_IN_SECONDS,
        allowedAttempts: OTP_MAX_ATTEMPTS,
        storeOTP: "hashed",
        generateOTP: ({ email }) => getFixedOtp(fixedOtpByEmail, email),
        async sendVerificationOTP({ email, otp, type }) {
          if (getFixedOtp(fixedOtpByEmail, email) !== undefined) {
            return;
          }

          await emailOtpSender({ email, otp, type });
        },
      }),
    ],
  });
}
