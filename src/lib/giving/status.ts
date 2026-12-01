import "server-only";
import { createLogger } from "@/lib/platform/log";
import { maskEmail } from "./gift";
import { postgresGivingRepo, type PaymentRow } from "./repo";
import { stripe } from "./stripe";

/*
 * What the thank-you step may know about a gift (02 §3): amount, type,
 * status and a masked email. The verified webhook writes "paid"; while it
 * hasn't arrived yet, the provider's live status fills in for display only.
 */

export type GiftStatus = {
  amountCents: number;
  kind: "once" | "monthly" | "business";
  status: "succeeded" | "processing" | "failed" | "pending" | "refunded";
  email: string | null;
};

const log = createLogger("give.status");

async function liveStatus(payment: PaymentRow): Promise<GiftStatus["status"]> {
  if (payment.provider !== "stripe") return "pending";
  try {
    if (payment.kind === "gift") {
      const intent = await stripe().paymentIntents.retrieve(payment.provider_ref);
      if (intent.status === "succeeded") return "succeeded";
      if (intent.status === "processing") return "processing";
      if (intent.status === "requires_payment_method" && intent.last_payment_error) return "failed";
      return "pending";
    }
    const invoice = await stripe().invoices.retrieve(payment.provider_ref);
    return invoice.status === "paid" ? "succeeded" : "pending";
  } catch (error) {
    log.warn("live status failed", { error });
    return "pending";
  }
}

export async function giftStatus(publicRef: string): Promise<GiftStatus | null> {
  const repo = postgresGivingRepo();
  const payment = await repo.findPaymentByPublicRef(publicRef);
  if (!payment || payment.kind === "store_order") return null;
  const person = payment.person_id ? await repo.findPerson(payment.person_id) : null;
  const stored = payment.status;
  const status: GiftStatus["status"] =
    stored === "pending" ? await liveStatus(payment) : stored === "partially_refunded" || stored === "refunded" ? "refunded" : stored;
  return {
    amountCents: payment.amount_cents,
    kind: payment.kind === "sponsor_invoice" ? "business" : payment.kind === "subscription_invoice" ? "monthly" : "once",
    status,
    email: person?.email ? maskEmail(person.email) : null,
  };
}
