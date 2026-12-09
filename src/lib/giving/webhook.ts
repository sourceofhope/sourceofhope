import type Stripe from "stripe";
import { newPublicRef } from "./gift";
import type { GivingRepo, PaymentRow, SubscriptionStatus } from "./repo";

/*
 * Stripe webhook handling for gifts and sponsorships (slice 4.4, 02 §6).
 * The verified webhook is the source of truth for "paid". The caller runs
 * this through the webhook ledger, so a repeat delivery of a processed
 * event never runs it twice; each step is also safe to repeat on its own
 * (status updates are idempotent, receipts are claimed once per payment).
 */

export type StripeEventDeps = {
  repo: GivingRepo;
  /** Send TSOH's receipt for a succeeded payment (called at most once per payment). */
  sendReceipt: (payment: PaymentRow) => Promise<void>;
  /** The invoice a PaymentIntent paid, for refunds of subscription payments. */
  invoiceForPaymentIntent: (paymentIntentId: string) => Promise<string | null>;
  /** The store's older checkout (invoice_id metadata), unchanged from before. */
  handleStoreIntent?: (intent: Stripe.PaymentIntent) => Promise<void>;
};

const isV2 = (metadata: Stripe.Metadata | null | undefined) => metadata?.app === "v2";

export function subscriptionStatus(status: Stripe.Subscription.Status): SubscriptionStatus {
  switch (status) {
    case "active":
    case "trialing":
      return "active";
    case "past_due":
    case "unpaid":
    case "paused":
      return "past_due";
    case "canceled":
    case "incomplete_expired":
      return "canceled";
    default:
      return "incomplete";
  }
}

function invoiceSubscription(invoice: Stripe.Invoice): { id: string; metadata: Stripe.Metadata } | null {
  const details = invoice.parent?.subscription_details;
  if (!details?.subscription) return null;
  const id = typeof details.subscription === "string" ? details.subscription : details.subscription.id;
  return { id, metadata: details.metadata ?? {} };
}

async function succeed(deps: StripeEventDeps, payment: PaymentRow, amountCents: number) {
  if (payment.status !== "succeeded" || payment.amount_cents !== amountCents) {
    await deps.repo.updatePayment(payment.id, { status: "succeeded", amount_cents: amountCents });
  }
  if (!(await deps.repo.claimReceipt(payment.id))) return;
  try {
    await deps.sendReceipt({ ...payment, status: "succeeded", amount_cents: amountCents });
  } catch (error) {
    // Release the claim so Stripe's retry of this event sends it.
    await deps.repo.updatePayment(payment.id, { receipt_sent_at: null });
    throw error;
  }
}

async function onInvoice(invoice: Stripe.Invoice, deps: StripeEventDeps, outcome: "succeeded" | "failed", at: string) {
  const parent = invoiceSubscription(invoice);
  if (!parent || !isV2(parent.metadata) || !invoice.id) return;
  const subscription = await deps.repo.findSubscription(parent.id);
  if (!subscription) throw new Error(`no subscription row for ${parent.id}`);

  let payment = await deps.repo.findPayment("stripe", invoice.id);
  const amount = outcome === "succeeded" ? invoice.amount_paid : invoice.amount_due;
  if (!payment) {
    payment = await deps.repo.insertPayment({
      provider: "stripe",
      provider_ref: invoice.id,
      public_ref: newPublicRef(),
      kind: subscription.kind === "business_sponsor" ? "sponsor_invoice" : "subscription_invoice",
      amount_cents: amount,
      fee_covered_cents: Number(parent.metadata.fee_covered_cents ?? 0) || 0,
      designation: subscription.designation,
      tribute_type: subscription.tribute_type,
      tribute_name: subscription.tribute_name,
      person_id: subscription.person_id,
      status: "pending",
      subscription_id: subscription.id,
      utm_source: subscription.utm_source ?? undefined,
      utm_medium: subscription.utm_medium ?? undefined,
      utm_campaign: subscription.utm_campaign ?? undefined,
      utm_content: subscription.utm_content ?? undefined,
      landing_path: subscription.landing_path ?? undefined,
    });
  }
  if (outcome === "failed") {
    // Stripe retries a failed renewal; each failure moves failed_at on, and a later success keeps it (recovered).
    if (payment.status === "pending" || payment.status === "failed") await deps.repo.updatePayment(payment.id, { status: "failed", failed_at: at });
    return;
  }
  if (subscription.status !== "canceled" && subscription.status !== "active") await deps.repo.updateSubscription(subscription.id, { status: "active" });
  await succeed(deps, payment, amount);
}

export async function handleStripeEvent(event: Stripe.Event, deps: StripeEventDeps): Promise<void> {
  const at = new Date(event.created * 1000).toISOString();
  switch (event.type) {
    case "payment_intent.succeeded": {
      const intent = event.data.object;
      if (isV2(intent.metadata) && intent.metadata.kind === "gift") {
        const payment = await deps.repo.findPayment("stripe", intent.id);
        if (!payment) throw new Error(`no payment row for ${intent.id}`);
        await succeed(deps, payment, intent.amount_received);
      } else if (intent.metadata?.invoice_id && deps.handleStoreIntent) {
        await deps.handleStoreIntent(intent);
      }
      return;
    }
    case "payment_intent.payment_failed": {
      const intent = event.data.object;
      if (!isV2(intent.metadata) || intent.metadata.kind !== "gift") return;
      const payment = await deps.repo.findPayment("stripe", intent.id);
      // A later retry with another card can still succeed; a success is never undone.
      if (payment?.status === "pending" || payment?.status === "failed") await deps.repo.updatePayment(payment.id, { status: "failed", failed_at: at });
      return;
    }
    case "invoice.paid":
      return onInvoice(event.data.object, deps, "succeeded", at);
    case "invoice.payment_failed":
      return onInvoice(event.data.object, deps, "failed", at);
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const sub = event.data.object;
      if (!isV2(sub.metadata)) return;
      const row = await deps.repo.findSubscription(sub.id);
      if (!row) return;
      const status = event.type === "customer.subscription.deleted" ? "canceled" : subscriptionStatus(sub.status);
      const amount = sub.items.data[0]?.price?.unit_amount ?? row.amount_cents;
      if (status !== row.status || amount !== row.amount_cents) {
        await deps.repo.updateSubscription(row.id, {
          status,
          amount_cents: amount,
          ...(status === "canceled" ? { canceled_at: new Date((sub.canceled_at ?? event.created) * 1000).toISOString() } : {}),
        });
      }
      return;
    }
    case "charge.refunded": {
      const charge = event.data.object;
      const intentId = typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id;
      if (!intentId) return;
      let payment = await deps.repo.findPayment("stripe", intentId);
      if (!payment) {
        const invoiceId = await deps.invoiceForPaymentIntent(intentId);
        if (invoiceId) payment = await deps.repo.findPayment("stripe", invoiceId);
      }
      if (!payment) return;
      const status = charge.amount_refunded >= charge.amount ? "refunded" : "partially_refunded";
      // Stripe's amount_refunded is the running total; ours can't exceed what was paid.
      const refunded = Math.min(charge.amount_refunded, payment.amount_cents);
      if (payment.status !== status || payment.refunded_cents !== refunded) await deps.repo.updatePayment(payment.id, { status, refunded_cents: refunded });
      return;
    }
    default:
      return;
  }
}
