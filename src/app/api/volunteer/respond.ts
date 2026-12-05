import "server-only";
import { NextResponse } from "next/server";
import { env } from "@/lib/env.server";
import { encodeLinkSession, LINK_COOKIE, LINK_SESSION_SECONDS, linkSecret } from "@/lib/links/session";
import { createLogger } from "@/lib/platform/log";
import { isDocuSignConfigured } from "@/lib/volunteer/docusign-config";
import { syncCapacityLater } from "@/lib/volunteer/intake";
import type { SignupOutcome } from "@/lib/volunteer/signup";
import { sendSignupEmails } from "@/lib/volunteer/signup-emails";

const log = createLogger("volunteer.signup");

/**
 * After a successful sign-up or a finished Eventbrite RSVP: the emails
 * (slice 6.2), the Eventbrite capacity resync (6.5), and a two-hour cookie
 * so the person can sign now in this browser (02 §5.5).
 */
export async function signedUpResponse(result: Extract<SignupOutcome, { ok: true }>): Promise<NextResponse> {
  try {
    await sendSignupEmails(result.partyId);
  } catch (error) {
    // The sign-up stands; staff can resend from the portal.
    log.error("signup emails failed", { error });
  }
  syncCapacityLater({ partyId: result.partyId });
  const canSignNow = isDocuSignConfigured() && result.signsFor.length > 0;
  const response = NextResponse.json({ ok: true, signsFor: result.signsFor, emailed: result.emailed, confirmed: result.confirmed, cutoffAt: result.cutoffAt, canSignNow });
  if (canSignNow) {
    const value = encodeLinkSession({ linkId: "signup", purpose: "sign", subjectType: "party", subjectId: result.partyId, expiresAt: Date.now() + LINK_SESSION_SECONDS * 1000 }, linkSecret(env()));
    response.cookies.set(LINK_COOKIE, value, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: LINK_SESSION_SECONDS });
  }
  return response;
}
