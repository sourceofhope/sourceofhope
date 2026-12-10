import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db/client";
import { postgresWebhookLedger } from "@/lib/db/platform";
import { verifyPayPalWebhook } from "@/lib/giving/paypal";
import { sendGiftReceipt } from "@/lib/giving/receipt";
import { postgresGivingRepo } from "@/lib/giving/repo";
import { createLogger } from "@/lib/platform/log";
import { processOnce } from "@/lib/platform/webhooks";
import { storePayPalCaptured, storePayPalRefunded } from "@/lib/store/order-events";
import { postgresStoreOrderRepo } from "@/lib/store/orders.server";

const log = createLogger("webhooks.paypal");

type PayPalEvent = {
  id: string;
  event_type: string;
  resource: { id?: string; custom_id?: string; status?: string; amount?: { value: string }; supplementary_data?: { related_ids?: { order_id?: string } } };
};

/**
 * POST /api/webhooks/paypal — capture completions and refunds for PayPal
 * gifts, verified with PayPal and deduped through the ledger (02 §6).
 */
export async function POST(request: Request) {
  if (!isDatabaseConfigured()) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const event = (await request.json().catch(() => null)) as PayPalEvent | null;
  if (!event?.id || !event.event_type) return NextResponse.json({ error: "invalid" }, { status: 400 });
  if (!(await verifyPayPalWebhook(request.headers, event))) return NextResponse.json({ error: "bad_signature" }, { status: 400 });

  const repo = postgresGivingRepo();
  try {
    await processOnce(postgresWebhookLedger(), { provider: "paypal", externalEventId: event.id, type: event.event_type }, async () => {
      const orderId = event.resource.supplementary_data?.related_ids?.order_id;
      const payment = orderId ? await repo.findPayment("paypal", orderId) : event.resource.custom_id ? await repo.findPaymentByPublicRef(event.resource.custom_id) : null;
      if (!payment) {
        // Not a gift: maybe a store order (slice 7.3). Contact and shipping came with the capture on return.
        if (!orderId) return;
        const store = postgresStoreOrderRepo();
        if (event.event_type === "PAYMENT.CAPTURE.COMPLETED") {
          await storePayPalCaptured(store, orderId, { purchase_units: [{ payments: { captures: [{ id: event.resource.id }] } }] });
        } else if (event.event_type === "PAYMENT.CAPTURE.REFUNDED" && event.resource.amount) {
          await storePayPalRefunded(store, orderId, Math.round(Number(event.resource.amount.value) * 100));
        }
        return;
      }
      if (event.event_type === "PAYMENT.CAPTURE.COMPLETED") {
        const amount = event.resource.amount ? Math.round(Number(event.resource.amount.value) * 100) : payment.amount_cents;
        if (payment.status !== "succeeded") await repo.updatePayment(payment.id, { status: "succeeded", amount_cents: amount });
        if (await repo.claimReceipt(payment.id)) {
          try {
            await sendGiftReceipt({ ...payment, status: "succeeded", amount_cents: amount });
          } catch (error) {
            await repo.updatePayment(payment.id, { receipt_sent_at: null });
            throw error;
          }
        }
      } else if (event.event_type === "PAYMENT.CAPTURE.DENIED" && payment.status === "pending") {
        await repo.updatePayment(payment.id, { status: "failed", failed_at: new Date().toISOString() });
      } else if (event.event_type === "PAYMENT.CAPTURE.REFUNDED") {
        // Each refund event carries that refund's amount; the ledger runs each event once, so they add up.
        const thisRefund = event.resource.amount ? Math.round(Number(event.resource.amount.value) * 100) : payment.amount_cents;
        const refunded = Math.min(payment.refunded_cents + thisRefund, payment.amount_cents);
        await repo.updatePayment(payment.id, { status: refunded >= payment.amount_cents ? "refunded" : "partially_refunded", refunded_cents: refunded });
      }
    });
    return NextResponse.json({ received: true });
  } catch (error) {
    log.error("paypal webhook failed", { type: event.event_type, error });
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
