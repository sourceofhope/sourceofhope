import { describe, expect, it } from "vitest";
import { dashboardUrl, parsePage, parsePeriod, periodRange } from "./ops";

describe("periodRange", () => {
  // 2026-12-09 02:00 UTC is still Dec 8 in Central.
  const now = new Date("2026-12-09T02:00:00Z");

  it("counts months and years from midnight Central", () => {
    expect(periodRange("month", now)).toEqual({ from: "2026-12-01T06:00:00.000Z", to: null });
    expect(periodRange("lastMonth", now)).toEqual({ from: "2026-11-01T05:00:00.000Z", to: "2026-12-01T06:00:00.000Z" });
    expect(periodRange("year", now)).toEqual({ from: "2026-01-01T06:00:00.000Z", to: null });
    expect(periodRange("lastYear", now)).toEqual({ from: "2025-01-01T06:00:00.000Z", to: "2026-01-01T06:00:00.000Z" });
  });

  it("uses the Central date near midnight UTC on the first of a month", () => {
    // 2027-01-01 03:00 UTC is still Dec 31 in Central: "this month" is December.
    expect(periodRange("month", new Date("2027-01-01T03:00:00Z")).from).toBe("2026-12-01T06:00:00.000Z");
    expect(periodRange("lastMonth", new Date("2026-01-15T12:00:00Z"))).toEqual({ from: "2025-12-01T06:00:00.000Z", to: "2026-01-01T06:00:00.000Z" });
  });

  it("has a rolling 30 days and an all-time view", () => {
    expect(periodRange("30d", now)).toEqual({ from: "2026-11-09T02:00:00.000Z", to: null });
    expect(periodRange("all", now)).toEqual({ from: null, to: null });
  });
});

describe("filters", () => {
  it("fall back to safe defaults", () => {
    expect(parsePeriod("year")).toBe("year");
    expect(parsePeriod("forever")).toBe("30d");
    expect(parsePage("3")).toBe(3);
    expect(parsePage("-1")).toBe(1);
    expect(parsePage("1.5")).toBe(1);
  });
});

describe("dashboardUrl", () => {
  it("links Stripe objects by their prefix, in test or live mode", () => {
    expect(dashboardUrl("stripe", "pi_123", true)).toBe("https://dashboard.stripe.com/test/payments/pi_123");
    expect(dashboardUrl("stripe", "in_123", false)).toBe("https://dashboard.stripe.com/invoices/in_123");
    expect(dashboardUrl("stripe", "sub_9", false)).toBe("https://dashboard.stripe.com/subscriptions/sub_9");
    expect(dashboardUrl("stripe", "cus_9", true)).toBe("https://dashboard.stripe.com/test/customers/cus_9");
  });

  it("gives no link for unknown ids or PayPal", () => {
    expect(dashboardUrl("stripe", "ch_1", true)).toBeNull();
    expect(dashboardUrl("stripe", "pi_1/../x", true)).toBeNull();
    expect(dashboardUrl("paypal", "5O190127TN364715T", false)).toBeNull();
  });
});
