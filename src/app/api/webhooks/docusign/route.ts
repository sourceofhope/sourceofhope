import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db/client";
import { postgresWebhookLedger } from "@/lib/db/platform";
import type { ConnectEvent } from "@/lib/docusign/client";
import { env } from "@/lib/env.server";
import { createLogger } from "@/lib/platform/log";
import { processOnce, verifyHmac } from "@/lib/platform/webhooks";
import { applyConnectEvent } from "@/lib/volunteer/signing";

const log = createLogger("webhooks.docusign");

/**
 * POST /api/webhooks/docusign — Connect events, verified with the account's
 * HMAC key and deduped through the ledger (02 §5.2, §8.1). The only way an
 * agreement becomes completed.
 */
export async function POST(request: Request) {
  const key = env().DOCUSIGN_CONNECT_HMAC_KEY;
  if (!key || !isDatabaseConfigured()) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const payload = await request.text();
  if (!verifyHmac({ payload, signature: request.headers.get("x-docusign-signature-1"), secret: key })) return NextResponse.json({ error: "bad_signature" }, { status: 401 });
  let event: ConnectEvent;
  try {
    event = JSON.parse(payload) as ConnectEvent;
  } catch {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }
  const id = `${event.data?.envelopeId ?? "unknown"}:${event.event}:${event.generatedDateTime ?? ""}`;
  try {
    await processOnce(postgresWebhookLedger(), { provider: "docusign", externalEventId: id, type: event.event }, () => applyConnectEvent(event));
    return NextResponse.json({ received: true });
  } catch (error) {
    log.error("connect event failed", { type: event.event, error });
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
