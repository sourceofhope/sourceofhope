import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db/client";
import { env } from "@/lib/env.server";
import { hubSearch } from "@/lib/hub-url";
import { createLogger } from "@/lib/platform/log";
import { RATE_LIMITS } from "@/lib/platform/rate-limit";
import { SigningError, startSigning } from "@/lib/volunteer/signing";
import { limited, unavailable } from "../../give/guard";
import { linkSession } from "../link/session";

const log = createLogger("volunteer.sign");

/** POST /api/volunteer/sign — a fresh embedded-signing URL for this link session (slice 6.3). */
export async function POST(request: Request) {
  if (!isDatabaseConfigured()) return unavailable();
  const tooMany = await limited(request, RATE_LIMITS.signing);
  if (tooMany) return tooMany;
  const session = await linkSession();
  if (!session) return NextResponse.json({ ok: false, error: "expired" }, { status: 401 });
  const site = env().NEXT_PUBLIC_SITE_URL ?? new URL(request.url).origin;
  const back = session.purpose === "complete" || session.purpose === "guardian" || session.purpose === "finish" ? session.purpose : "manage";
  try {
    const url = await startSigning(session, `${site}/${hubSearch({ action: "volunteer", step: back })}`);
    return NextResponse.json({ ok: true, url });
  } catch (error) {
    if (error instanceof SigningError) return NextResponse.json({ ok: false, error: error.code }, { status: 409 });
    log.error("signing failed", { error });
    return NextResponse.json({ ok: false, error: "failed" }, { status: 502 });
  }
}
