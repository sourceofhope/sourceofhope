import "server-only";
import { db } from "@/lib/db/client";
import { requireEnv } from "@/lib/env.server";

/*
 * Staff sign-in links in the terminal, for local testing. In `next dev`
 * (or with STAFF_LINKS_TO_CONSOLE=true outside production), staff sign-in
 * and invite links are printed to the server console instead of emailed.
 * Never on a production deployment: those links sign someone in.
 */

export function staffLinksToConsole(): boolean {
  if (process.env.VERCEL_ENV === "production") return false;
  return process.env.NODE_ENV === "development" || process.env.STAFF_LINKS_TO_CONSOLE === "true";
}

type LinkType = "magiclink" | "invite";

function print(type: LinkType, email: string, hashedToken: string) {
  const url = new URL("/staff/auth/confirm", requireEnv("NEXT_PUBLIC_SITE_URL"));
  url.searchParams.set("token_hash", hashedToken);
  url.searchParams.set("type", type);
  const label = type === "invite" ? "Staff invite" : "Staff sign-in";
  // Deliberately the plain console: this is the link itself, for the developer at the terminal.
  console.log(`\n── ${label} link for ${email} (not emailed: local testing) ──\n${url.toString()}\n`);
}

/** Print a sign-in link for an existing, active staff member. Says nothing about anyone else. */
export async function printSignInLink(email: string): Promise<void> {
  const { data: staff } = await db().from("staff_users").select("id").eq("email", email.toLowerCase()).eq("active", true).maybeSingle();
  if (!staff) {
    console.log(`\n── No active staff member with ${email}; no sign-in link printed ──\n`);
    return;
  }
  const { data, error } = await db().auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data.properties?.hashed_token) throw new Error(`sign-in link: ${error?.message ?? "no token"}`);
  print("magiclink", email, data.properties.hashed_token);
}

/** Create the auth user for an invite and print its link. Returns the new auth user's id. */
export async function printInviteLink(email: string): Promise<string | null> {
  const { data, error } = await db().auth.admin.generateLink({ type: "invite", email });
  if (error || !data.user || !data.properties?.hashed_token) return null;
  print("invite", email, data.properties.hashed_token);
  return data.user.id;
}
