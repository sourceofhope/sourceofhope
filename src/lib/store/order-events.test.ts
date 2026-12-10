import type Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { handleStoreStripeEvent, storePayPalCaptured, storePayPalRefunded, type StoreOrderRepo } from "./order-events";
import type { OrderContact, StoreStatus } from "./order-rules";

type Row = { id: string; provider: "stripe" | "paypal"; provider_ref: string; payment_ref: string | null; status: StoreStatus; totalCents: number; contact: OrderContact | null };

function fakeRepo(rows: Row[]): StoreOrderRepo & { rows: Row[] } {
  return {
    rows,
    async findByProviderRef(provider, ref) {
      return rows.find((r) => r.provider === provider && r.provider_ref === ref) ?? null;
    },
    async findByPaymentRef(provider, ref) {
      return rows.find((r) => r.provider === provider && r.payment_ref === ref) ?? null;
    },
    async markPaid(id, paymentRef, contact) {
      Object.assign(rows.find((r) => r.id === id)!, { status: "paid", payment_ref: paymentRef, contact });
    },
    async setStatus(id, status) {
      rows.find((r) => r.id === id)!.status = status;
    },
  };
}

const event = (type: string, object: unknown) => ({ id: `evt_${type}`, type, created: 1_800_000_000, data: { object } }) as unknown as Stripe.Event;
const row = (overrides: Partial<Row>): Row => ({ id: "o1", provider: "stripe", provider_ref: "cs_1", payment_ref: null, status: "pending", totalCents: 5000, contact: null, ...overrides });

describe("store orders from Stripe", () => {
  it("a paid Checkout Session marks its order paid with the customer's shipping", async () => {
    const repo = fakeRepo([row({})]);
    await handleStoreStripeEvent(
      event("checkout.session.completed", {
        id: "cs_1",
        payment_status: "paid",
        payment_intent: "pi_9",
        metadata: { order_type: "storefront" },
        customer_details: { name: "Sam", email: "sam@example.org", phone: null },
        collected_information: { shipping_details: { name: "Sam Ship", address: { line1: "1 Main", city: "Dallas", state: "TX", postal_code: "75201", country: "US" } } },
      }),
      repo,
    );
    expect(repo.rows[0]).toMatchObject({ status: "paid", payment_ref: "pi_9", contact: { name: "Sam Ship", email: "sam@example.org", city: "Dallas" } });
  });

  it("ignores unpaid sessions, other checkouts, and repeats", async () => {
    const repo = fakeRepo([row({})]);
    await handleStoreStripeEvent(event("checkout.session.completed", { id: "cs_1", payment_status: "unpaid", metadata: { order_type: "storefront" } }), repo);
    await handleStoreStripeEvent(event("checkout.session.completed", { id: "cs_1", payment_status: "paid", metadata: {} }), repo);
    expect(repo.rows[0].status).toBe("pending");
    repo.rows[0].status = "fulfilled";
    await handleStoreStripeEvent(event("checkout.session.completed", { id: "cs_1", payment_status: "paid", metadata: { order_type: "storefront" } }), repo);
    expect(repo.rows[0].status).toBe("fulfilled");
  });

  it("self-checkout: the PaymentIntent pays the order it was recorded with", async () => {
    const repo = fakeRepo([row({ provider_ref: "pi_5" })]);
    await handleStoreStripeEvent(event("payment_intent.succeeded", { id: "pi_5", metadata: { order_type: "storefront", invoice_id: "in_5" } }), repo);
    expect(repo.rows[0]).toMatchObject({ status: "paid", payment_ref: "pi_5" });
  });

  it("only a full refund marks the order refunded", async () => {
    const repo = fakeRepo([row({ status: "fulfilled", payment_ref: "pi_9" })]);
    await handleStoreStripeEvent(event("charge.refunded", { payment_intent: "pi_9", amount: 5000, amount_refunded: 1000 }), repo);
    expect(repo.rows[0].status).toBe("fulfilled");
    await handleStoreStripeEvent(event("charge.refunded", { payment_intent: "pi_9", amount: 5000, amount_refunded: 5000 }), repo);
    expect(repo.rows[0].status).toBe("refunded");
  });
});

describe("store orders from PayPal", () => {
  it("a capture marks the order paid with the capture id and shipping; a refund marks it refunded", async () => {
    const repo = fakeRepo([row({ provider: "paypal", provider_ref: "ORDER1" })]);
    const captured = await storePayPalCaptured(repo, "ORDER1", {
      payer: { email_address: "pat@example.org", name: { given_name: "Pat", surname: "P" } },
      purchase_units: [{ shipping: { address: { address_line_1: "2 Elm", admin_area_2: "Plano", admin_area_1: "TX", postal_code: "75023", country_code: "US" } }, payments: { captures: [{ id: "CAP1" }] } }],
    });
    expect(captured).toBe(true);
    expect(repo.rows[0]).toMatchObject({ status: "paid", payment_ref: "CAP1", contact: { name: "Pat P", city: "Plano" } });
    expect(await storePayPalCaptured(repo, "ORDER1", {})).toBe(false);
    expect(await storePayPalRefunded(repo, "ORDER1", 1000)).toBe(false);
    expect(repo.rows[0].status).toBe("paid");
    expect(await storePayPalRefunded(repo, "ORDER1", 5000)).toBe(true);
    expect(repo.rows[0].status).toBe("refunded");
    expect(await storePayPalRefunded(repo, "NOPE", 5000)).toBe(false);
  });
});
