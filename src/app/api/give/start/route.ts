import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db/client";
import { giftRequestSchema } from "@/lib/giving/gift";
import { startGift } from "@/lib/giving/start";
import { isStripeConfigured } from "@/lib/giving/stripe";
import { createLogger } from "@/lib/platform/log";
import { RATE_LIMITS } from "@/lib/platform/rate-limit";
import { limited, unavailable } from "../guard";

const log = createLogger("give.start");

/**
 * POST /api/give/start — begin a one-time or monthly gift (slice 4.4).
 * Returns the Payment Element's client secret and the opaque public_ref.
 * The amount is recomputed here from the gift's choices, never trusted.
 */
export async function POST(request: Request) {
  if (!isDatabaseConfigured() || !isStripeConfigured()) return unavailable();
  const tooMany = await limited(request, RATE_LIMITS.paymentCreate);
  if (tooMany) return tooMany;
  const parsed = giftRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });
  try {
    return NextResponse.json(await startGift(parsed.data));
  } catch (error) {
    log.error("start gift failed", { error });
    return NextResponse.json({ error: "failed" }, { status: 502 });
  }
}
