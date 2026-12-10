import { describe, expect, it } from "vitest";
import { comparePayment, compareStoreOrder, compareSubscription, fromCheckoutSession, fromInvoice, fromPaymentIntent, fromPayPalOrder, planDriftSync } from "./reconcile-rules";

describe("provider state", () => {
  it("reads a PaymentIntent and its charge's refunds", () => {
    expect(fromPaymentIntent({ status: "succeeded", amount_received: 5000, latest_charge: { amount: 5000, amount_refunded: 0 } })).toEqual({ state: "paid", amountCents: 5000, refundedCents: 0 });
    expect(fromPaymentIntent({ status: "succeeded", amount_received: 5000, latest_charge: { amount: 5000, amount_refunded: 1000 } }).state).toBe("partially_refunded");
    expect(fromPaymentIntent({ status: "succeeded", amount_received: 5000, latest_charge: { amount: 5000, amount_refunded: 5000 } }).state).toBe("refunded");
    expect(fromPaymentIntent({ status: "requires_payment_method", amount_received: 0 }).state).toBe("unpaid");
    // An unexpanded charge id can't say anything about refunds.
    expect(fromPaymentIntent({ status: "succeeded", amount_received: 5000, latest_charge: "ch_1" })).toEqual({ state: "paid", amountCents: 5000, refundedCents: null });
  });

  it("reads invoices, Checkout Sessions and PayPal orders", () => {
    expect(fromInvoice({ status: "paid", amount_paid: 2500 })).toEqual({ state: "paid", amountCents: 2500, refundedCents: null, refundsUnknown: true });
    expect(fromInvoice({ status: "open", amount_paid: 0 }).state).toBe("unpaid");
    expect(fromCheckoutSession({ payment_status: "paid", amount_total: 6213 })).toEqual({ state: "paid", amountCents: 6213, refundedCents: null, refundsUnknown: true });
    expect(fromCheckoutSession({ payment_status: "unpaid", amount_total: 6213 }).state).toBe("unpaid");
    const order = (status: string) => ({ status: "COMPLETED", purchase_units: [{ payments: { captures: [{ status, amount: { value: "25.00" } }] } }] });
    expect(fromPayPalOrder(order("COMPLETED"))).toEqual({ state: "paid", amountCents: 2500, refundedCents: null });
    expect(fromPayPalOrder(order("REFUNDED")).state).toBe("refunded");
    expect(fromPayPalOrder(order("PARTIALLY_REFUNDED")).state).toBe("partially_refunded");
    expect(fromPayPalOrder({ status: "APPROVED" }).state).toBe("unpaid");
  });
});

describe("comparePayment", () => {
  const ours = (status: string, amount = 5000, refunded = 0) => ({ status, amount_cents: amount, refunded_cents: refunded });

  it("finds nothing when we agree", () => {
    expect(comparePayment(ours("succeeded"), { state: "paid", amountCents: 5000, refundedCents: 0 })).toEqual([]);
    expect(comparePayment(ours("pending"), { state: "unpaid", amountCents: null, refundedCents: null })).toEqual([]);
    expect(comparePayment(ours("failed"), { state: "unpaid", amountCents: null, refundedCents: null })).toEqual([]);
    expect(comparePayment(ours("partially_refunded", 5000, 1000), { state: "partially_refunded", amountCents: 5000, refundedCents: 1000 })).toEqual([]);
  });

  it("flags a payment the provider took that we still call pending (a missed webhook)", () => {
    expect(comparePayment(ours("pending"), { state: "paid", amountCents: 5000, refundedCents: 0 })).toEqual([{ field: "status", ours: "pending", theirs: "paid" }]);
  });

  it("flags refunds we didn't hear about, and different amounts", () => {
    expect(comparePayment(ours("succeeded"), { state: "refunded", amountCents: 5000, refundedCents: 5000 })).toEqual([
      { field: "status", ours: "succeeded", theirs: "refunded" },
      { field: "refunded", ours: "0", theirs: "5000" },
    ]);
    expect(comparePayment(ours("succeeded", 5000), { state: "paid", amountCents: 4900, refundedCents: 0 })).toEqual([{ field: "amount", ours: "5000", theirs: "4900" }]);
  });

  it("trusts our refund when the provider object can't show refunds", () => {
    expect(comparePayment(ours("refunded", 2500, 2500), fromInvoice({ status: "paid", amount_paid: 2500 }))).toEqual([]);
    expect(comparePayment(ours("pending", 2500), fromInvoice({ status: "paid", amount_paid: 2500 }))).toEqual([{ field: "status", ours: "pending", theirs: "paid" }]);
  });

  it("flags a record the provider doesn't have", () => {
    expect(comparePayment(ours("succeeded"), { state: "missing" })).toEqual([{ field: "missing", ours: "succeeded", theirs: "missing" }]);
    // An abandoned checkout the provider has dropped is fine.
    expect(comparePayment(ours("pending"), { state: "missing" })).toEqual([]);
  });
});

describe("compareStoreOrder", () => {
  it("treats packing and shipping as paid, and canceled as fine only while unpaid", () => {
    const paid = { state: "paid" as const, amountCents: 6213, refundedCents: null };
    expect(compareStoreOrder({ status: "fulfilled", total_cents: 6213 }, paid)).toEqual([]);
    expect(compareStoreOrder({ status: "canceled", total_cents: 6213 }, { state: "unpaid", amountCents: null, refundedCents: null })).toEqual([]);
    expect(compareStoreOrder({ status: "canceled", total_cents: 6213 }, paid)).toEqual([{ field: "status", ours: "canceled", theirs: "paid" }]);
    expect(compareStoreOrder({ status: "paid", total_cents: 6213 }, { ...paid, amountCents: 6000 })).toEqual([{ field: "amount", ours: "6213", theirs: "6000" }]);
  });
});

describe("compareSubscription", () => {
  it("flags status and amount differences", () => {
    expect(compareSubscription({ status: "active", amount_cents: 2500 }, { status: "active", amountCents: 2500 })).toEqual([]);
    expect(compareSubscription({ status: "active", amount_cents: 2500 }, { status: "canceled", amountCents: 3000 })).toEqual([
      { field: "status", ours: "active", theirs: "canceled" },
      { field: "amount", ours: "2500", theirs: "3000" },
    ]);
    expect(compareSubscription({ status: "active", amount_cents: 2500 }, { status: "missing" })).toEqual([{ field: "missing", ours: "active", theirs: "missing" }]);
    expect(compareSubscription({ status: "incomplete", amount_cents: 2500 }, { status: "missing" })).toEqual([]);
  });
});

describe("planDriftSync", () => {
  const record = (recordId: string, drift: { field: "status" | "amount" | "refunded" | "missing"; ours: string; theirs: string }[]) => ({ source: "payment" as const, recordId, provider: "stripe" as const, providerRef: `pi_${recordId}`, drift });

  it("adds new differences, refreshes ones seen again, resolves settled ones, and leaves unchecked records alone", () => {
    const plan = planDriftSync(
      [record("a", [{ field: "status", ours: "pending", theirs: "paid" }]), record("b", []), record("c", [{ field: "amount", ours: "5000", theirs: "4900" }])],
      [
        { id: "d1", source: "payment", record_id: "a", field: "status" },
        { id: "d2", source: "payment", record_id: "b", field: "status" },
        { id: "d3", source: "payment", record_id: "z", field: "missing" },
        { id: "d4", source: "payment", record_id: "c", field: "status" },
      ],
    );
    expect(plan.refresh).toEqual([{ id: "d1", ours: "pending", theirs: "paid" }]);
    expect(plan.insert).toEqual([{ source: "payment", recordId: "c", provider: "stripe", providerRef: "pi_c", field: "amount", ours: "5000", theirs: "4900" }]);
    expect(plan.resolve).toEqual(["d2", "d4"]);
  });
});
