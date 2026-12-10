import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { isDatabaseConfigured } from "@/lib/db/client";
import { postgresWebhookLedger } from "@/lib/db/platform";
import { env } from "@/lib/env.server";
import { sendGiftReceipt } from "@/lib/giving/receipt";
import { postgresGivingRepo } from "@/lib/giving/repo";
import { stripe } from "@/lib/giving/stripe";
import { handleStripeEvent } from "@/lib/giving/webhook";
import { createLogger } from "@/lib/platform/log";
import { processOnce } from "@/lib/platform/webhooks";
import { handleStoreStripeEvent } from "@/lib/store/order-events";
import { postgresStoreOrderRepo } from "@/lib/store/orders.server";

const log = createLogger("webhooks.stripe");

/** The store's checkout, unchanged: finalize and settle its invoice once the payment covers it. */
async function handleStoreIntent(intent: Stripe.PaymentIntent) {
  const invoiceId = intent.metadata.invoice_id;
  const client = stripe();
  const invoice = await client.invoices.retrieve(invoiceId);
  if (invoice.status === "draft") await client.invoices.finalizeInvoice(invoiceId, { auto_advance: false });
  const refreshed = await client.invoices.retrieve(invoiceId);
  // Never mark an order paid unless the payment covers it in full.
  if (intent.amount_received < refreshed.total) {
    log.error("store payment does not cover invoice", { intent: intent.id, invoice: invoiceId });
    await client.invoices.update(invoiceId, { metadata: { ...refreshed.metadata, checkout_status: "amount_mismatch", payment_intent_id: intent.id } });
    return;
  }
  if (refreshed.status !== "paid") await client.invoices.pay(invoiceId, { paid_out_of_band: true });
  await client.invoices.update(invoiceId, { metadata: { ...refreshed.metadata, checkout_status: "paid", payment_intent_id: intent.id } });
}

async function invoiceForPaymentIntent(paymentIntentId: string): Promise<string | null> {
  const payments = await stripe().invoicePayments.list({ payment: { type: "payment_intent", payment_intent: paymentIntentId }, limit: 1 });
  const invoice = payments.data[0]?.invoice;
  return typeof invoice === "string" ? invoice : (invoice?.id ?? null);
}

/**
 * POST /api/webhooks/stripe — verified by signature, deduped through the
 * webhook ledger, safe to retry (02 §6, §8.1). Errors return 500 so Stripe
 * retries with backoff.
 */
export async function POST(request: Request) {
  const secret = env().STRIPE_WEBHOOK_SECRET;
  if (!secret || !env().STRIPE_SECRET_KEY) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const signature = request.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "unsigned" }, { status: 400 });

  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(await request.text(), signature, secret);
  } catch {
    return NextResponse.json({ error: "bad_signature" }, { status: 400 });
  }

  const deps = { repo: postgresGivingRepo(), sendReceipt: (payment: Parameters<typeof sendGiftReceipt>[0]) => sendGiftReceipt(payment), invoiceForPaymentIntent, handleStoreIntent };
  try {
    if (!isDatabaseConfigured()) {
      // The store works without the database; gifts need it, so they wait for a retry.
      if (event.type === "payment_intent.succeeded" && event.data.object.metadata?.invoice_id) await handleStoreIntent(event.data.object);
      else if (event.data.object && "metadata" in event.data.object && (event.data.object.metadata as Stripe.Metadata | null)?.app === "v2") throw new Error("database not configured");
      return NextResponse.json({ received: true });
    }
    const result = await processOnce(postgresWebhookLedger(), { provider: "stripe", externalEventId: event.id, type: event.type }, async () => {
      await handleStripeEvent(event, deps);
      // Store orders (slice 7.3): after the store's own invoice handling, so a paid order is settled in Stripe first.
      await handleStoreStripeEvent(event, postgresStoreOrderRepo());
    });
    return NextResponse.json({ received: true, result });
  } catch (error) {
    log.error("stripe webhook failed", { type: event.type, error });
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
