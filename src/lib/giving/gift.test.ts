import { describe, expect, it } from "vitest";
import { chargeCents, feeCents, giftRequestSchema, maskEmail, mealsFor, newPublicRef, parseDollars } from "./gift";

const valid = {
  kind: "once",
  amountCents: 10_000,
  coverFee: false,
  designation: "general",
  tribute: null,
  donor: { firstName: "Ana", lastName: "Diaz", email: "ana@example.com" },
  attribution: { utm_source: "print" },
  locale: "en",
};

describe("amounts", () => {
  it("adds 3% when the donor covers the fee, rounded to the cent", () => {
    expect(feeCents(10_000)).toBe(300);
    expect(feeCents(2_550)).toBe(77);
    expect(chargeCents(10_000, true)).toBe(10_300);
    expect(chargeCents(10_000, false)).toBe(10_000);
  });

  it("parses typed amounts to cents", () => {
    expect(parseDollars("$1,250.50")).toBe(125_050);
    expect(parseDollars("25")).toBe(2_500);
    expect(parseDollars("2.5")).toBe(250);
    expect(parseDollars("ten")).toBeNull();
    expect(parseDollars("1.234")).toBeNull();
    expect(parseDollars("-5")).toBeNull();
  });

  it("shows meals only when the ratio is set", () => {
    expect(mealsFor(100, 4)).toBe(400);
    expect(mealsFor(25, 2.5)).toBe(62);
    expect(mealsFor(100, null)).toBeNull();
    expect(mealsFor(0, 4)).toBeNull();
  });
});

describe("giftRequestSchema", () => {
  it("accepts a valid gift", () => {
    expect(giftRequestSchema.safeParse(valid).success).toBe(true);
  });

  it("enforces the $5 minimum and the online maximum", () => {
    expect(giftRequestSchema.safeParse({ ...valid, amountCents: 499 }).success).toBe(false);
    expect(giftRequestSchema.safeParse({ ...valid, amountCents: 2_500_001 }).success).toBe(false);
    expect(giftRequestSchema.safeParse({ ...valid, amountCents: 1_000.5 }).success).toBe(false);
  });

  it("only takes known designations", () => {
    expect(giftRequestSchema.safeParse({ ...valid, designation: "servingHope" }).success).toBe(true);
    expect(giftRequestSchema.safeParse({ ...valid, designation: "anything" }).success).toBe(false);
  });

  it("rejects a client-supplied total or other extra fields", () => {
    expect(giftRequestSchema.safeParse({ ...valid, totalCents: 1 }).success).toBe(false);
  });

  it("drops bad attribution instead of failing the gift", () => {
    const parsed = giftRequestSchema.parse({ ...valid, attribution: { utm_source: "<x>", landing_path: "/give" } });
    expect(parsed.attribution).toEqual({ landing_path: "/give" });
  });
});

describe("references and masking", () => {
  it("makes unguessable, URL-safe refs that the Hub accepts", () => {
    const a = newPublicRef();
    expect(a).toMatch(/^[A-Za-z0-9_-]{24}$/);
    expect(newPublicRef()).not.toBe(a);
  });

  it("masks emails", () => {
    expect(maskEmail("jordan@example.com")).toBe("j•••@example.com");
    expect(maskEmail("bad")).toBe("•••");
  });
});
