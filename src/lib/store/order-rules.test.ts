import { describe, expect, it } from "vitest";
import { contactFromPayPalOrder, contactFromStripeSession, orderNumber, parseStoreFilter, staffMoves } from "./order-rules";

describe("staffMoves", () => {
  it("lets staff pack, ship and cancel, but never mark paid or refunded", () => {
    expect(staffMoves("paid")).toEqual(["processing", "fulfilled", "canceled"]);
    expect(staffMoves("processing")).toEqual(["fulfilled", "canceled"]);
    expect(staffMoves("fulfilled")).toEqual(["processing"]);
    expect(staffMoves("pending")).toEqual(["canceled"]);
    expect(staffMoves("refunded")).toEqual([]);
    expect(staffMoves("canceled")).toEqual([]);
    for (const status of ["pending", "paid", "processing", "fulfilled", "canceled", "refunded"] as const) {
      expect(staffMoves(status)).not.toContain("paid");
      expect(staffMoves(status)).not.toContain("refunded");
    }
  });

  it("opens the list on orders to fulfill", () => {
    expect(parseStoreFilter(undefined)).toBe("to_fulfill");
    expect(parseStoreFilter("fulfilled")).toBe("fulfilled");
    expect(parseStoreFilter("x")).toBe("to_fulfill");
  });
});

describe("contact from providers", () => {
  it("reads a Stripe Checkout Session's customer and shipping (new and old field names)", () => {
    const address = { line1: "1 Main St", line2: null, city: "Dallas", state: "TX", postal_code: "75201", country: "US" };
    const contact = contactFromStripeSession({
      customer_details: { name: "Billing Name", email: "a@example.org", phone: "+12145550100" },
      collected_information: { shipping_details: { name: "Ship To", address } },
    });
    expect(contact).toEqual({ name: "Ship To", email: "a@example.org", phone: "+12145550100", line1: "1 Main St", line2: null, city: "Dallas", state: "TX", postalCode: "75201", country: "US" });
    expect(contactFromStripeSession({ customer_details: { name: "Billing Name", email: null }, shipping_details: { name: null, address } }).name).toBe("Billing Name");
  });

  it("reads a captured PayPal order's payer and shipping", () => {
    const contact = contactFromPayPalOrder({
      payer: { name: { given_name: "Pat", surname: "Payer" }, email_address: "pat@example.org" },
      purchase_units: [{ shipping: { name: { full_name: "Pat Payer" }, address: { address_line_1: "2 Elm", admin_area_2: "Plano", admin_area_1: "TX", postal_code: "75023", country_code: "US" } } }],
    });
    expect(contact).toEqual({ name: "Pat Payer", email: "pat@example.org", phone: null, line1: "2 Elm", line2: null, city: "Plano", state: "TX", postalCode: "75023", country: "US" });
  });

  it("keeps only short strings", () => {
    const contact = contactFromStripeSession({ customer_details: { name: `  ${"x".repeat(500)}  `, email: 5 as unknown as string } });
    expect(contact.name).toHaveLength(200);
    expect(contact.email).toBeNull();
  });
});

describe("orderNumber", () => {
  it("is short and readable", () => {
    expect(orderNumber("3f2a9c1e-0000-4000-8000-000000000000")).toBe("3F2A9C1E");
  });
});
