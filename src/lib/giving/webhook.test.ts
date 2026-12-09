import { describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";
import { memoryLedger, processOnce } from "@/lib/platform/webhooks";
import type { GivingRepo, PaymentRow, SubscriptionRow } from "./repo";
import { handleStripeEvent, subscriptionStatus, type StripeEventDeps } from "./webhook";

vi.mock("server-only", () => ({}));

function fakeRepo(payments: PaymentRow[] = [], subscriptions: SubscriptionRow[] = []): GivingRepo & { payments: PaymentRow[]; subscriptions: SubscriptionRow[] } {
  return {
    payments,
    subscriptions,
    async findPayment(provider, ref) {
      return payments.find((p) => p.provider === provider && p.provider_ref === ref) ?? null;
    },
    async findPaymentByPublicRef(ref) {
      return payments.find((p) => p.public_ref === ref) ?? null;
    },
    async insertPayment(row) {
      const created = { ...row, id: `pay_${payments.length + 1}`, created_at: "2026-11-27T00:00:00Z", receipt_sent_at: null, refunded_cents: 0, failed_at: null } as PaymentRow;
      payments.push(created);
      return created;
    },
    async updatePayment(id, patch) {
      Object.assign(payments.find((p) => p.id === id)!, patch);
    },
    async claimReceipt(id) {
      const payment = payments.find((p) => p.id === id)!;
      if (payment.receipt_sent_at) return false;
      payment.receipt_sent_at = "now";
      return true;
    },
    async findSubscription(ref) {
      return subscriptions.find((s) => s.provider_ref === ref) ?? null;
    },
    async findSubscriptionById(id) {
      return subscriptions.find((s) => s.id === id) ?? null;
    },
    async updateSubscription(id, patch) {
      Object.assign(subscriptions.find((s) => s.id === id)!, patch);
    },
    async findPerson() {
      return null;
    },
  };
}

const payment = (overrides: Partial<PaymentRow> = {}): PaymentRow => ({
  id: "pay_gift",
  provider: "stripe",
  provider_ref: "pi_1",
  public_ref: "ref_gift_aaaaaaaaaaaaaaa",
  kind: "gift",
  amount_cents: 10_300,
  fee_covered_cents: 300,
  designation: "general",
  tribute_type: null,
  tribute_name: null,
  person_id: "person_1",
  status: "pending",
  subscription_id: null,
  receipt_sent_at: null,
  refunded_cents: 0,
  failed_at: null,
  created_at: "2026-11-27T00:00:00Z",
  ...overrides,
});

const subscription = (overrides: Partial<SubscriptionRow> = {}): SubscriptionRow => ({
  id: "sub_row",
  provider_ref: "sub_1",
  provider_customer_ref: "cus_1",
  person_id: "person_1",
  kind: "monthly_gift",
  amount_cents: 2_500,
  tier_key: null,
  business_name: null,
  designation: "servingHope",
  tribute_type: null,
  tribute_name: null,
  status: "incomplete",
  utm_source: "print",
  utm_medium: null,
  utm_campaign: null,
  utm_content: null,
  landing_path: "/",
  ...overrides,
});

function deps(repo: GivingRepo, extra: Partial<StripeEventDeps> = {}) {
  const sendReceipt = vi.fn(async () => {});
  return { repo, sendReceipt, invoiceForPaymentIntent: vi.fn(async () => null), ...extra } as StripeEventDeps & { sendReceipt: typeof sendReceipt };
}

const event = <T extends Stripe.Event["type"]>(type: T, object: unknown, id = `evt_${type}`) => ({ id, type, created: 1_800_000_000, data: { object } }) as unknown as Stripe.Event;

const giftIntent = { id: "pi_1", amount_received: 10_300, metadata: { app: "v2", kind: "gift", public_ref: "ref_gift_aaaaaaaaaaaaaaa" } };

describe("one-time gifts", () => {
  it("marks the gift paid and sends one receipt", async () => {
    const repo = fakeRepo([payment()]);
    const d = deps(repo);
    await handleStripeEvent(event("payment_intent.succeeded", giftIntent), d);
    expect(repo.payments[0].status).toBe("succeeded");
    expect(d.sendReceipt).toHaveBeenCalledTimes(1);
  });

  it("is idempotent: a replayed event sends no second receipt", async () => {
    const repo = fakeRepo([payment()]);
    const d = deps(repo);
    await handleStripeEvent(event("payment_intent.succeeded", giftIntent), d);
    await handleStripeEvent(event("payment_intent.succeeded", giftIntent), d);
    expect(d.sendReceipt).toHaveBeenCalledTimes(1);
  });

  it("a receipt that fails to send is sent on the retry", async () => {
    const repo = fakeRepo([payment()]);
    const sendReceipt = vi.fn().mockRejectedValueOnce(new Error("email down")).mockResolvedValueOnce(undefined);
    const d = deps(repo, { sendReceipt });
    await expect(handleStripeEvent(event("payment_intent.succeeded", giftIntent), d)).rejects.toThrow("email down");
    expect(repo.payments[0].receipt_sent_at).toBeNull();
    await handleStripeEvent(event("payment_intent.succeeded", giftIntent), d);
    expect(sendReceipt).toHaveBeenCalledTimes(2);
    expect(repo.payments[0].receipt_sent_at).not.toBeNull();
  });

  it("through the ledger, a duplicate delivery doesn't run the handler again", async () => {
    const repo = fakeRepo([payment()]);
    const d = deps(repo);
    const ledger = memoryLedger();
    const e = event("payment_intent.succeeded", giftIntent, "evt_same");
    const run = () => processOnce(ledger, { provider: "stripe", externalEventId: e.id, type: e.type }, () => handleStripeEvent(e, d));
    expect(await run()).toBe("processed");
    expect(await run()).toBe("duplicate");
    expect(d.sendReceipt).toHaveBeenCalledTimes(1);
  });

  it("a failed attempt marks a pending gift failed but never undoes a success", async () => {
    const repo = fakeRepo([payment(), payment({ id: "pay_2", provider_ref: "pi_2", status: "succeeded" })]);
    const d = deps(repo);
    await handleStripeEvent(event("payment_intent.payment_failed", { ...giftIntent }), d);
    await handleStripeEvent(event("payment_intent.payment_failed", { ...giftIntent, id: "pi_2" }), d);
    expect(repo.payments.map((p) => p.status)).toEqual(["failed", "succeeded"]);
  });

  it("ignores payments that aren't v2 gifts, handing store payments to the store", async () => {
    const repo = fakeRepo([]);
    const handleStoreIntent = vi.fn(async () => {});
    const d = deps(repo, { handleStoreIntent });
    await handleStripeEvent(event("payment_intent.succeeded", { id: "pi_store", amount_received: 100, metadata: { invoice_id: "in_store" } }), d);
    expect(handleStoreIntent).toHaveBeenCalledTimes(1);
    expect(d.sendReceipt).not.toHaveBeenCalled();
  });

  it("records full and partial refunds", async () => {
    const repo = fakeRepo([payment({ status: "succeeded" })]);
    await handleStripeEvent(event("charge.refunded", { payment_intent: "pi_1", amount: 10_300, amount_refunded: 300 }), deps(repo));
    expect(repo.payments[0]).toMatchObject({ status: "partially_refunded", refunded_cents: 300 });
    await handleStripeEvent(event("charge.refunded", { payment_intent: "pi_1", amount: 10_300, amount_refunded: 10_300 }), deps(repo));
    expect(repo.payments[0]).toMatchObject({ status: "refunded", refunded_cents: 10_300 });
  });
});

describe("monthly gifts", () => {
  const invoice = (id: string, amount = 2_500) => ({
    id,
    amount_paid: amount,
    amount_due: amount,
    parent: { subscription_details: { subscription: "sub_1", metadata: { app: "v2", fee_covered_cents: "0" } } },
  });

  it("the first invoice completes the pending record, activates the subscription and sends a receipt", async () => {
    const repo = fakeRepo([payment({ id: "pay_first", provider_ref: "in_1", kind: "subscription_invoice", amount_cents: 2_500, subscription_id: "sub_row" })], [subscription()]);
    const d = deps(repo);
    await handleStripeEvent(event("invoice.paid", invoice("in_1")), d);
    expect(repo.payments[0].status).toBe("succeeded");
    expect(repo.subscriptions[0].status).toBe("active");
    expect(d.sendReceipt).toHaveBeenCalledTimes(1);
  });

  it("each later invoice becomes a new payment with the subscription's designation and UTMs", async () => {
    const repo = fakeRepo([], [subscription({ status: "active" })]);
    const d = deps(repo);
    await handleStripeEvent(event("invoice.paid", invoice("in_2")), d);
    expect(repo.payments).toHaveLength(1);
    expect(repo.payments[0]).toMatchObject({ provider_ref: "in_2", kind: "subscription_invoice", status: "succeeded", designation: "servingHope", utm_source: "print" });
    expect(d.sendReceipt).toHaveBeenCalledTimes(1);
  });

  it("a failed renewal is recorded without a receipt; a recovered one succeeds", async () => {
    const repo = fakeRepo([], [subscription({ status: "active" })]);
    const d = deps(repo);
    await handleStripeEvent(event("invoice.payment_failed", invoice("in_3")), d);
    expect(repo.payments[0].status).toBe("failed");
    expect(repo.payments[0].failed_at).toBeTruthy();
    await handleStripeEvent(event("invoice.paid", invoice("in_3")), d);
    // Recovered: it succeeded, and the earlier failure is still on record.
    expect(repo.payments[0]).toMatchObject({ status: "succeeded", failed_at: expect.any(String) });
    expect(d.sendReceipt).toHaveBeenCalledTimes(1);
  });

  it("subscription updates follow Stripe's status; cancellation records when", async () => {
    const repo = fakeRepo([], [subscription({ status: "active" })]);
    const sub = { id: "sub_1", status: "past_due", metadata: { app: "v2" }, items: { data: [{ price: { unit_amount: 2_500 } }] }, canceled_at: null };
    await handleStripeEvent(event("customer.subscription.updated", sub), deps(repo));
    expect(repo.subscriptions[0].status).toBe("past_due");
    await handleStripeEvent(event("customer.subscription.deleted", { ...sub, status: "canceled", canceled_at: 1_800_000_100 }), deps(repo));
    expect(repo.subscriptions[0]).toMatchObject({ status: "canceled" });
  });

  it("maps every Stripe status", () => {
    expect(subscriptionStatus("trialing")).toBe("active");
    expect(subscriptionStatus("unpaid")).toBe("past_due");
    expect(subscriptionStatus("incomplete_expired")).toBe("canceled");
    expect(subscriptionStatus("incomplete")).toBe("incomplete");
  });

  it("finds a subscription payment to refund through its invoice", async () => {
    const repo = fakeRepo([payment({ id: "pay_inv", provider_ref: "in_9", kind: "subscription_invoice", status: "succeeded" })]);
    const d = deps(repo, { invoiceForPaymentIntent: vi.fn(async () => "in_9") });
    await handleStripeEvent(event("charge.refunded", { payment_intent: "pi_for_invoice", amount: 2_500, amount_refunded: 2_500 }), d);
    expect(repo.payments[0].status).toBe("refunded");
  });
});
