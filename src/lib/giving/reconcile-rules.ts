import type { SubscriptionStatus } from "./repo";

/*
 * reconcile-payments (slice 7.5): what Stripe or PayPal says about a
 * payment, subscription or store order, in one shape, and how it differs
 * from our mirror. Pure, so every rule is tested without a provider.
 */

/** Where the money stands at the provider. */
export type Settled = "paid" | "unpaid" | "refunded" | "partially_refunded";

/** `refundsUnknown`: the provider object can't show refunds (invoices, Checkout Sessions), so a refund on our side isn't a difference. */
export type TheirPayment = { state: Settled; amountCents: number | null; refundedCents: number | null; refundsUnknown?: true } | { state: "missing" };
export type TheirSubscription = { status: SubscriptionStatus; amountCents: number | null } | { status: "missing" };

export type DriftField = "status" | "amount" | "refunded" | "missing";
/** Amount and refunded values are cents, as strings; status values are status words. */
export type Drift = { field: DriftField; ours: string; theirs: string };

const OUR_PAYMENT: Record<string, Settled> = {
  pending: "unpaid",
  failed: "unpaid",
  succeeded: "paid",
  refunded: "refunded",
  partially_refunded: "partially_refunded",
};

const OUR_STORE: Record<string, Settled> = {
  pending: "unpaid",
  canceled: "unpaid",
  paid: "paid",
  processing: "paid",
  fulfilled: "paid",
  refunded: "refunded",
};

const moneyMoved = (s: Settled) => s !== "unpaid";

function compare(oursStatus: string, oursSettled: Settled, ours: { amountCents: number; refundedCents: number | null }, theirs: TheirPayment): Drift[] {
  // An abandoned checkout the provider has since dropped isn't a difference.
  if (theirs.state === "missing") return moneyMoved(oursSettled) ? [{ field: "missing", ours: oursStatus, theirs: "missing" }] : [];
  const drift: Drift[] = [];
  const refundHidden = theirs.refundsUnknown && theirs.state === "paid" && (oursSettled === "refunded" || oursSettled === "partially_refunded");
  if (oursSettled !== theirs.state && !refundHidden) drift.push({ field: "status", ours: oursStatus, theirs: theirs.state });
  if (moneyMoved(oursSettled) && moneyMoved(theirs.state)) {
    if (theirs.amountCents !== null && theirs.amountCents !== ours.amountCents) drift.push({ field: "amount", ours: String(ours.amountCents), theirs: String(theirs.amountCents) });
    if (ours.refundedCents !== null && theirs.refundedCents !== null && theirs.refundedCents !== ours.refundedCents) {
      drift.push({ field: "refunded", ours: String(ours.refundedCents), theirs: String(theirs.refundedCents) });
    }
  }
  return drift;
}

/** A gift or a monthly or sponsorship payment. */
export function comparePayment(ours: { status: string; amount_cents: number; refunded_cents: number }, theirs: TheirPayment): Drift[] {
  return compare(ours.status, OUR_PAYMENT[ours.status] ?? "unpaid", { amountCents: ours.amount_cents, refundedCents: ours.refunded_cents }, theirs);
}

/**
 * A store order. Canceled is fine while nothing was paid; a canceled order
 * that was paid shows as a difference, so someone refunds it.
 */
export function compareStoreOrder(ours: { status: string; total_cents: number }, theirs: TheirPayment): Drift[] {
  return compare(ours.status, OUR_STORE[ours.status] ?? "unpaid", { amountCents: ours.total_cents, refundedCents: null }, theirs);
}

export function compareSubscription(ours: { status: string; amount_cents: number }, theirs: TheirSubscription): Drift[] {
  if (theirs.status === "missing") return ours.status === "active" || ours.status === "past_due" ? [{ field: "missing", ours: ours.status, theirs: "missing" }] : [];
  const drift: Drift[] = [];
  if (theirs.status !== ours.status) drift.push({ field: "status", ours: ours.status, theirs: theirs.status });
  if (theirs.amountCents !== null && theirs.amountCents !== ours.amount_cents) drift.push({ field: "amount", ours: String(ours.amount_cents), theirs: String(theirs.amountCents) });
  return drift;
}

/* Provider objects → TheirPayment. Only the fields these read are typed. */

type StripeCharge = { amount: number; amount_refunded: number } | string | null | undefined;

const refundState = (charge: { amount: number; amount_refunded: number }): Settled =>
  charge.amount_refunded <= 0 ? "paid" : charge.amount_refunded >= charge.amount ? "refunded" : "partially_refunded";

/** A PaymentIntent, retrieved with `expand: ["latest_charge"]`. */
export function fromPaymentIntent(intent: { status: string; amount_received: number; latest_charge?: StripeCharge }): TheirPayment {
  if (intent.status !== "succeeded") return { state: "unpaid", amountCents: null, refundedCents: null };
  const charge = typeof intent.latest_charge === "object" && intent.latest_charge ? intent.latest_charge : null;
  return { state: charge ? refundState(charge) : "paid", amountCents: intent.amount_received, refundedCents: charge ? charge.amount_refunded : null };
}

/** A subscription invoice. An invoice doesn't show refunds; the charge.refunded webhook records those. */
export function fromInvoice(invoice: { status: string | null; amount_paid: number }): TheirPayment {
  return invoice.status === "paid" ? { state: "paid", amountCents: invoice.amount_paid, refundedCents: null, refundsUnknown: true } : { state: "unpaid", amountCents: null, refundedCents: null };
}

/** A Checkout Session (store express checkout), when there's no PaymentIntent to ask instead. */
export function fromCheckoutSession(session: { payment_status: string; amount_total: number | null }): TheirPayment {
  return session.payment_status === "paid" ? { state: "paid", amountCents: session.amount_total, refundedCents: null, refundsUnknown: true } : { state: "unpaid", amountCents: null, refundedCents: null };
}

type PayPalCapture = { status?: string; amount?: { value: string } };

/** A PayPal order (Orders API v2): its first capture says paid or refunded. */
export function fromPayPalOrder(order: { status?: string; purchase_units?: { payments?: { captures?: PayPalCapture[] } }[] }): TheirPayment {
  const capture = order.purchase_units?.[0]?.payments?.captures?.[0];
  if (order.status !== "COMPLETED" || !capture) return { state: "unpaid", amountCents: null, refundedCents: null };
  const amountCents = capture.amount ? Math.round(Number(capture.amount.value) * 100) : null;
  const state: Settled = capture.status === "REFUNDED" ? "refunded" : capture.status === "PARTIALLY_REFUNDED" ? "partially_refunded" : capture.status === "COMPLETED" ? "paid" : "unpaid";
  return { state, amountCents, refundedCents: null };
}

export type DriftSource = "payment" | "subscription" | "store_order";
export type Checked = { source: DriftSource; recordId: string; provider: "stripe" | "paypal"; providerRef: string; drift: Drift[] };
export type OpenDrift = { id: string; source: DriftSource; record_id: string; field: DriftField };

/**
 * How one run changes payment_drift: new differences are added, ones seen
 * again are refreshed, and ones a checked record no longer has are
 * resolved. Records that weren't checked (an error, or out of time) keep
 * their open rows as they are.
 */
export function planDriftSync(checked: Checked[], open: OpenDrift[]) {
  const openByKey = new Map(open.map((o) => [`${o.source}:${o.record_id}:${o.field}`, o]));
  const insert: (Omit<Checked, "drift"> & Drift)[] = [];
  const refresh: { id: string; ours: string; theirs: string }[] = [];
  const seen = new Set<string>();
  for (const record of checked) {
    for (const d of record.drift) {
      const key = `${record.source}:${record.recordId}:${d.field}`;
      seen.add(key);
      const row = openByKey.get(key);
      if (row) refresh.push({ id: row.id, ours: d.ours, theirs: d.theirs });
      else insert.push({ source: record.source, recordId: record.recordId, provider: record.provider, providerRef: record.providerRef, ...d });
    }
  }
  const checkedKeys = new Set(checked.map((c) => `${c.source}:${c.recordId}`));
  const resolve = open.filter((o) => checkedKeys.has(`${o.source}:${o.record_id}`) && !seen.has(`${o.source}:${o.record_id}:${o.field}`)).map((o) => o.id);
  return { insert, refresh, resolve };
}
