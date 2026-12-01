import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db/client";
import { env } from "@/lib/env.server";
import { encodeLinkSession, LINK_COOKIE, LINK_SESSION_SECONDS, linkSecret } from "@/lib/links/session";
import { isDocuSignConfigured } from "@/lib/volunteer/docusign-config";
import { createLogger } from "@/lib/platform/log";
import { RATE_LIMITS } from "@/lib/platform/rate-limit";
import { signupSchema } from "@/lib/volunteer/signup-schema";
import { signUp } from "@/lib/volunteer/signup";
import { sendSignupEmails } from "@/lib/volunteer/signup-emails";
import { limited, unavailable } from "../../give/guard";

const log = createLogger("volunteer.signup");

/**
 * POST /api/volunteer/signup — a party signs up for shifts (slice 6.1).
 * Party rules are checked here; capacity, the cutoff and duplicates in one
 * database transaction. Then the emails go out (slice 6.2).
 */
export async function POST(request: Request) {
  if (!isDatabaseConfigured()) return unavailable();
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  // A filled honeypot is a bot: answer as if it worked, store nothing.
  if (body && typeof body.website === "string" && body.website.length > 0) return NextResponse.json({ ok: true, signsFor: [], emailed: [], confirmed: [], cutoffAt: new Date().toISOString(), canSignNow: false });
  const tooMany = await limited(request, RATE_LIMITS.volunteerSignup);
  if (tooMany) return NextResponse.json({ ok: false, error: "too_many" }, { status: 429 });
  const parsed = signupSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ ok: false, error: "invalid", issues: parsed.error.issues.map((i) => ({ code: i.message, key: undefined })) }, { status: 400 });
  try {
    const result = await signUp(parsed.data);
    if (!result.ok) return NextResponse.json(result, { status: result.error === "failed" ? 502 : 409 });
    try {
      await sendSignupEmails(result.partyId);
    } catch (error) {
      // The sign-up stands; staff can resend from the portal.
      log.error("signup emails failed", { error });
    }
    const canSignNow = isDocuSignConfigured() && result.signsFor.length > 0;
    const response = NextResponse.json({ ok: true, signsFor: result.signsFor, emailed: result.emailed, confirmed: result.confirmed, cutoffAt: result.cutoffAt, canSignNow });
    if (canSignNow) {
      // The person who just signed up can sign now, in this browser, for two hours (02 §5.5).
      const value = encodeLinkSession({ linkId: "signup", purpose: "sign", subjectType: "party", subjectId: result.partyId, expiresAt: Date.now() + LINK_SESSION_SECONDS * 1000 }, linkSecret(env()));
      response.cookies.set(LINK_COOKIE, value, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: LINK_SESSION_SECONDS });
    }
    return response;
  } catch (error) {
    log.error("signup failed", { error });
    return NextResponse.json({ ok: false, error: "failed" }, { status: 502 });
  }
}
