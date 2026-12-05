import { NextResponse } from "next/server";
import { z } from "zod";
import { isDatabaseConfigured } from "@/lib/db/client";
import { createLogger } from "@/lib/platform/log";
import { RATE_LIMITS } from "@/lib/platform/rate-limit";
import { signupSchema } from "@/lib/volunteer/signup-schema";
import { signUp } from "@/lib/volunteer/signup";
import { limited, unavailable } from "../../give/guard";
import { linkSession } from "../link/session";
import { signedUpResponse } from "../respond";

const log = createLogger("volunteer.finish");

const finishSchema = signupSchema.extend({
  /** Which form entry is which person imported from Eventbrite (by form key). */
  registrationIds: z.record(z.string().regex(/^[a-z0-9-]{1,24}$/), z.uuid()),
});

/**
 * POST /api/volunteer/finish — finish an Eventbrite RSVP (slice 6.5,
 * 02 §5.6). Only from the RSVP's emailed `finish` link. The same rules,
 * capacity and cutoff as any sign-up; the imported party is completed
 * rather than a new one created.
 */
export async function POST(request: Request) {
  if (!isDatabaseConfigured()) return unavailable();
  const session = await linkSession();
  if (!session || session.purpose !== "finish" || session.subjectType !== "party") return NextResponse.json({ ok: false, error: "unavailable" }, { status: 401 });
  const tooMany = await limited(request, RATE_LIMITS.volunteerSignup);
  if (tooMany) return NextResponse.json({ ok: false, error: "too_many" }, { status: 429 });
  const parsed = finishSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "invalid", issues: parsed.error.issues.map((i) => ({ code: i.message, key: undefined })) }, { status: 400 });
  const { registrationIds, ...signup } = parsed.data;
  try {
    const result = await signUp(signup, { partyId: session.subjectId, registrationIds });
    if (!result.ok) return NextResponse.json(result, { status: result.error === "failed" ? 502 : 409 });
    return await signedUpResponse(result);
  } catch (error) {
    log.error("finish failed", { error });
    return NextResponse.json({ ok: false, error: "failed" }, { status: 502 });
  }
}
