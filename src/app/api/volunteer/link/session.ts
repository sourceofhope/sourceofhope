import { cookies } from "next/headers";
import { env } from "@/lib/env.server";
import { decodeLinkSession, LINK_COOKIE, linkSecret, type LinkSession } from "@/lib/links/session";

/** The emailed-link session from this request's cookie, or null (02 §5.5). */
export async function linkSession(): Promise<LinkSession | null> {
  const store = await cookies();
  return decodeLinkSession(store.get(LINK_COOKIE)?.value, linkSecret(env()));
}
