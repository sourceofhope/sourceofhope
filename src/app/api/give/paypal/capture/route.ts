import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db/client";
import { capturePayPalGift, isPayPalConfigured } from "@/lib/giving/paypal";
import { sendGiftReceipt } from "@/lib/giving/receipt";
import { createLogger } from "@/lib/platform/log";
import { RATE_LIMITS } from "@/lib/platform/rate-limit";
import { limited, unavailable } from "../../guard";

const log = createLogger("give.paypal");

/** POST /api/give/paypal/capture — capture an order the donor approved. */
export async function POST(request: Request) {
  if (!isDatabaseConfigured() || !isPayPalConfigured()) return unavailable();
  const tooMany = await limited(request, RATE_LIMITS.paymentCreate);
  if (tooMany) return tooMany;
  const body = (await request.json().catch(() => null)) as { orderId?: unknown } | null;
  const orderId = typeof body?.orderId === "string" && /^[A-Z0-9]{5,40}$/.test(body.orderId) ? body.orderId : null;
  if (!orderId) return NextResponse.json({ error: "invalid" }, { status: 400 });
  try {
    const result = await capturePayPalGift(orderId, (payment) => sendGiftReceipt(payment));
    if (!result) return NextResponse.json({ error: "not_found" }, { status: 404 });
    return NextResponse.json(result);
  } catch (error) {
    log.error("paypal capture failed", { error });
    return NextResponse.json({ error: "failed" }, { status: 502 });
  }
}
