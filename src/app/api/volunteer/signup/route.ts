import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db/client";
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
  if (body && typeof body.website === "string" && body.website.length > 0) return NextResponse.json({ ok: true, signsFor: [], emailed: [], confirmed: [], cutoffAt: new Date().toISOString() });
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
    return NextResponse.json({ ok: true, signsFor: result.signsFor, emailed: result.emailed, confirmed: result.confirmed, cutoffAt: result.cutoffAt });
  } catch (error) {
    log.error("signup failed", { error });
    return NextResponse.json({ ok: false, error: "failed" }, { status: 502 });
  }
}
