import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db/client";
import { sponsorshipSchema } from "@/lib/giving/inquiry";
import { startSponsorship } from "@/lib/giving/inquiry.server";
import { isStripeConfigured } from "@/lib/giving/stripe";
import { createLogger } from "@/lib/platform/log";
import { RATE_LIMITS } from "@/lib/platform/rate-limit";
import { limited, unavailable } from "../guard";

const log = createLogger("give.sponsor");

/** POST /api/give/sponsor — start a Community Sponsor subscription at the tier's price. */
export async function POST(request: Request) {
  if (!isDatabaseConfigured() || !isStripeConfigured()) return unavailable();
  const tooMany = await limited(request, RATE_LIMITS.paymentCreate);
  if (tooMany) return tooMany;
  const parsed = sponsorshipSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });
  try {
    const started = await startSponsorship(parsed.data);
    if (!started) return NextResponse.json({ error: "unknown_tier" }, { status: 400 });
    return NextResponse.json(started);
  } catch (error) {
    log.error("start sponsorship failed", { error });
    return NextResponse.json({ error: "failed" }, { status: 502 });
  }
}
