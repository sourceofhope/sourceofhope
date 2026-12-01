import "server-only";
import { env, requireEnv } from "@/lib/env.server";

/*
 * Constant Contact API v3 (02 §6): add a sign-up to the newsletter list.
 * Constant Contact handles confirmation and unsubscribe; we store nothing.
 * The app uses a long-lived refresh token (a secret) to get access tokens,
 * cached in memory until shortly before they expire.
 */

const TOKEN_URL = "https://authentication.constantcontact.com/oauth2/default/v1/token";
const API = "https://api.cc.email/v3";

let cached: { token: string; expiresAt: number } | null = null;

export function isConstantContactConfigured(): boolean {
  const e = env();
  return Boolean(e.CONSTANT_CONTACT_CLIENT_ID && e.CONSTANT_CONTACT_REFRESH_TOKEN && e.CONSTANT_CONTACT_LIST_ID);
}

async function accessToken(fetcher: typeof fetch): Promise<string> {
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: requireEnv("CONSTANT_CONTACT_REFRESH_TOKEN"),
    client_id: requireEnv("CONSTANT_CONTACT_CLIENT_ID"),
  });
  const response = await fetcher(TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body, cache: "no-store" });
  if (!response.ok) throw new Error(`constant contact token ${response.status}`);
  const data = (await response.json()) as { access_token: string; expires_in: number };
  cached = { token: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
  return data.access_token;
}

/** Create or update the contact and add them to the list (Constant Contact's sign-up form endpoint). */
export async function addToNewsletter(email: string, fetcher: typeof fetch = fetch): Promise<void> {
  const token = await accessToken(fetcher);
  const response = await fetcher(`${API}/contacts/sign_up_form`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ email_address: email, list_memberships: [requireEnv("CONSTANT_CONTACT_LIST_ID")] }),
    cache: "no-store",
  });
  if (response.status === 401) cached = null;
  if (!response.ok) throw new Error(`constant contact sign-up ${response.status}`);
}

/** Tests only. */
export function resetTokenCache() {
  cached = null;
}
