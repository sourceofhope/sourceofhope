import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { LinkPurpose } from "./tokens";

/*
 * The short session an emailed link is exchanged for (02 §5.5): two hours,
 * HttpOnly, scoped to one subject and one purpose. The cookie holds a
 * signed claim, not the token, so the token never travels again.
 */

export const LINK_COOKIE = "tsoh_link";
export const LINK_SESSION_SECONDS = 2 * 60 * 60;

export type LinkSession = { linkId: string; purpose: LinkPurpose; subjectType: string; subjectId: string; expiresAt: number };

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function encodeLinkSession(session: LinkSession, secret: string): string {
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
}

export function decodeLinkSession(value: string | undefined, secret: string, now = Date.now()): LinkSession | null {
  if (!value) return null;
  const [payload, signature] = value.split(".");
  if (!payload || !signature) return null;
  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString()) as LinkSession;
    return session.expiresAt > now ? session : null;
  } catch {
    return null;
  }
}

/** The signing secret: LINK_SESSION_SECRET, or one derived from the service key where it isn't set (local, CI). */
export function linkSecret(env: { LINK_SESSION_SECRET?: string; SUPABASE_SERVICE_ROLE_KEY?: string }): string {
  if (env.LINK_SESSION_SECRET) return env.LINK_SESSION_SECRET;
  if (!env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("No secret for link sessions");
  return createHash("sha256").update(`link-session:${env.SUPABASE_SERVICE_ROLE_KEY}`).digest("base64url");
}
