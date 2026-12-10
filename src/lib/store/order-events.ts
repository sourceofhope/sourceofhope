import type Stripe from "stripe";
import { contactFromPayPalOrder, contactFromStripeSession, type OrderContact, type StoreStatus } from "./order-rules";

/*
 * What the payment providers tell us about store orders (slice 7.3). The
 * webhooks run these inside the webhook ledger, and each step is safe to
 * repeat: paid only moves a pending order, refunded only a paid one.
 */

export type StoreOrderRef = { id: string; status: StoreStatus; totalCents: number };

export interface StoreOrderRepo {
  findByProviderRef(provider: "stripe" | "paypal", ref: string): Promise<StoreOrderRef | null>;
  findByPaymentRef(provider: "stripe" | "paypal", ref: string): Promise<StoreOrderRef | null>;
  /** Mark paid, keep the payment's id, and fill any contact or shipping fields still empty. */
  markPaid(id: string, paymentRef: string, contact: OrderContact | null): Promise<void>;
  setStatus(id: string, status: StoreStatus): Promise<void>;
}

const PAYABLE: StoreStatus[] = ["pending", "canceled"];
const REFUNDABLE: StoreStatus[] = ["paid", "processing", "fulfilled", "canceled"];

const isStorefront = (metadata: Stripe.Metadata | null | undefined) => metadata?.order_type === "storefront";
const idOf = (value: string | { id: string } | null | undefined) => (typeof value === "string" ? value : (value?.id ?? null));

async function paid(repo: StoreOrderRepo, order: StoreOrderRef | null, paymentRef: string, contact: OrderContact | null): Promise<boolean> {
  if (!order || !PAYABLE.includes(order.status)) return false;
  await repo.markPaid(order.id, paymentRef, contact);
  return true;
}

export async function handleStoreStripeEvent(event: Stripe.Event, repo: StoreOrderRepo): Promise<void> {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const session = event.data.object;
      if (!isStorefront(session.metadata) || session.payment_status !== "paid") return;
      const paymentRef = idOf(session.payment_intent) ?? session.id;
      await paid(repo, await repo.findByProviderRef("stripe", session.id), paymentRef, contactFromStripeSession(session as Parameters<typeof contactFromStripeSession>[0]));
      return;
    }
    case "payment_intent.succeeded": {
      const intent = event.data.object;
      // Self-checkout: the order was recorded with the intent, contact and shipping included.
      if (!isStorefront(intent.metadata) || !intent.metadata.invoice_id) return;
      await paid(repo, await repo.findByProviderRef("stripe", intent.id), intent.id, null);
      return;
    }
    case "charge.refunded": {
      const charge = event.data.object;
      const intentId = idOf(charge.payment_intent);
      if (!intentId || charge.amount_refunded < charge.amount) return;
      const order = await repo.findByPaymentRef("stripe", intentId);
      if (order && REFUNDABLE.includes(order.status)) await repo.setStatus(order.id, "refunded");
      return;
    }
    default:
      return;
  }
}

/** A PayPal store order was captured (on return to the site, or by webhook). */
export async function storePayPalCaptured(
  repo: StoreOrderRepo,
  orderId: string,
  order: Parameters<typeof contactFromPayPalOrder>[0] & { purchase_units?: { payments?: { captures?: { id?: string }[] } }[] },
): Promise<boolean> {
  const captureId = order.purchase_units?.[0]?.payments?.captures?.[0]?.id ?? orderId;
  return paid(repo, await repo.findByProviderRef("paypal", orderId), captureId, contactFromPayPalOrder(order));
}

/** A PayPal refund on a store order: refunded once what's gone back covers the total. */
export async function storePayPalRefunded(repo: StoreOrderRepo, orderId: string, refundedCents: number): Promise<boolean> {
  const order = await repo.findByProviderRef("paypal", orderId);
  if (!order || !REFUNDABLE.includes(order.status) || refundedCents < order.totalCents) return false;
  await repo.setStatus(order.id, "refunded");
  return true;
}
