import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { db } from "@/lib/db/client";
import { env } from "@/lib/env.server";

/*
 * Emailed links (02 §5.5). A token is 32 random bytes; only its SHA-256
 * hash is stored. It travels in the URL fragment (`/link#t=…`), so servers,
 * proxies and logs never see it, and is exchanged for a short session.
 */

export type LinkPurpose = "complete" | "guardian" | "manage" | "finish" | "sign" | "subscription_manage";

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Create a single-purpose token and return the link to email. */
export async function issueLink(options: { purpose: LinkPurpose; subjectType: string; subjectId: string; expiresAt: Date }): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const { error } = await db().from("link_tokens").insert({
    purpose: options.purpose,
    subject_type: options.subjectType,
    subject_id: options.subjectId,
    token_hash: hashToken(token),
    expires_at: options.expiresAt.toISOString(),
  });
  if (error) throw new Error(`issue link: ${error.message}`);
  return `${env().NEXT_PUBLIC_SITE_URL ?? "https://thesourceofhope.org"}/link#t=${token}`;
}

export type RedeemedLink = { id: string; purpose: LinkPurpose; subjectType: string; subjectId: string; expiresAt: string };

/**
 * Look up a token: valid when it exists, isn't revoked and hasn't expired.
 * Links can be opened more than once until they expire (people re-open
 * emails); `used_at` records the first use.
 */
export async function redeemLink(token: string, now = new Date()): Promise<RedeemedLink | null> {
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(token)) return null;
  const { data, error } = await db()
    .from("link_tokens")
    .select("id, purpose, subject_type, subject_id, expires_at, used_at, revoked_at")
    .eq("token_hash", hashToken(token))
    .maybeSingle();
  if (error) throw new Error(`redeem link: ${error.message}`);
  if (!data || data.revoked_at || new Date(data.expires_at) <= now) return null;
  if (!data.used_at) await db().from("link_tokens").update({ used_at: now.toISOString() }).eq("id", data.id);
  return { id: data.id, purpose: data.purpose as LinkPurpose, subjectType: data.subject_type, subjectId: data.subject_id, expiresAt: data.expires_at };
}
