import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db/client";
import { orderIdFromWebhook } from "@/lib/events/eventbrite";
import { createLogger } from "@/lib/platform/log";
import { RATE_LIMITS } from "@/lib/platform/rate-limit";
import { importWebhookOrder } from "@/lib/volunteer/intake";
import { limited, unavailable } from "../../give/guard";

const log = createLogger("webhooks.eventbrite");

/**
 * POST /api/webhooks/eventbrite — order.placed and order.updated (slice
 * 6.5). Eventbrite doesn't sign webhooks, so the body is only a hint: we
 * accept an order API URL, fetch that order with our own token, and import
 * it only if it's for one of our listed events. The 15-minute job imports
 * anything a webhook misses.
 */
export async function POST(request: Request) {
  if (!isDatabaseConfigured()) return unavailable();
  const tooMany = await limited(request, RATE_LIMITS.eventbriteWebhook);
  if (tooMany) return tooMany;
  const body = (await request.json().catch(() => null)) as { api_url?: unknown } | null;
  const orderId = orderIdFromWebhook(body?.api_url);
  // Eventbrite's test ping and other actions carry no order: acknowledge and ignore.
  if (!orderId) return NextResponse.json({ ok: true, ignored: true });
  try {
    const outcome = await importWebhookOrder(orderId);
    return NextResponse.json({ ok: true, outcome });
  } catch (error) {
    log.error("eventbrite webhook failed", { error });
    // A 5xx asks Eventbrite to retry.
    return NextResponse.json({ ok: false }, { status: 502 });
  }
}
