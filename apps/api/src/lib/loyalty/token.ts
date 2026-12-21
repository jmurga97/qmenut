import { z } from "zod";

import { base64UrlDecode, base64UrlEncode } from "../base64url";

export const REDEMPTION_TTL_MS = 15 * 60 * 1000;

// One signing key for both: the `t` discriminant keeps a loyalty card from passing as a club pass and back.
const loyaltyTokenPayloadSchema = z.discriminatedUnion("t", [
  z.object({ v: z.literal(1), t: z.literal("card"), cid: z.string().min(1), rid: z.string().min(1) }),
  z.object({
    v: z.literal(1),
    t: z.literal("pass"),
    mid: z.string().min(1),
    rid: z.string().min(1),
    tv: z.number().int(),
  }),
]);

export type LoyaltyTokenPayload = z.infer<typeof loyaltyTokenPayloadSchema>;

export function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

interface SignLoyaltyTokenInput {
  secret: string;
  payload: LoyaltyTokenPayload;
}

export async function signLoyaltyToken({ secret, payload }: SignLoyaltyTokenInput): Promise<string> {
  const key = await importHmacKey(secret);
  const payloadB64 = base64UrlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payloadB64));

  return `${payloadB64}.${base64UrlEncode(new Uint8Array(signature))}`;
}

interface VerifyLoyaltyTokenInput {
  secret: string;
  token: string;
}

export async function verifyLoyaltyToken({
  secret,
  token,
}: VerifyLoyaltyTokenInput): Promise<LoyaltyTokenPayload | null> {
  const [payloadB64, sigB64, ...rest] = token.split(".");

  if (!payloadB64 || !sigB64 || rest.length > 0) {
    return null;
  }

  let signatureBytes: Uint8Array<ArrayBuffer>;

  try {
    signatureBytes = base64UrlDecode(sigB64);
  } catch {
    return null;
  }

  const key = await importHmacKey(secret);
  const isValid = await crypto.subtle.verify("HMAC", key, signatureBytes, new TextEncoder().encode(payloadB64));

  if (!isValid) {
    return null;
  }

  try {
    const json = new TextDecoder().decode(base64UrlDecode(payloadB64));
    const parsed = loyaltyTokenPayloadSchema.safeParse(JSON.parse(json));

    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
