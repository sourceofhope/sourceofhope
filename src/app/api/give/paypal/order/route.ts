import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db/client";
import { giftRequestSchema } from "@/lib/giving/gift";
import { createPayPalGift, isPayPalConfigured } from "@/lib/giving/paypal";
import { createLogger } from "@/lib/platform/log";
import { RATE_LIMITS } from "@/lib/platform/rate-limit";
import { limited, unavailable } from "../../guard";

const log = createLogger("give.paypal");

/** POST /api/give/paypal/order — a one-time gift through PayPal; the server sets the amount. */
export async function POST(request: Request) {
  if (!isDatabaseConfigured() || !isPayPalConfigured()) return unavailable();
  const tooMany = await limited(request, RATE_LIMITS.paymentCreate);
  if (tooMany) return tooMany;
  const parsed = giftRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || parsed.data.kind !== "once") return NextResponse.json({ error: "invalid" }, { status: 400 });
  try {
    return NextResponse.json(await createPayPalGift(parsed.data));
  } catch (error) {
    log.error("paypal order failed", { error });
    return NextResponse.json({ error: "failed" }, { status: 502 });
  }
}
