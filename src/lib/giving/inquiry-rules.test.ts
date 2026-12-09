import { describe, expect, it } from "vitest";
import { isInquiryStatus, parseInquiryFilter, parseInquiryType, settleInquiry } from "./inquiry-rules";

describe("settleInquiry", () => {
  it("assigns a new inquiry once it has an owner", () => {
    expect(settleInquiry({ status: "new", ownerId: "s1" })).toEqual({ status: "assigned", ownerId: "s1" });
  });

  it("puts an assigned inquiry back to new without an owner", () => {
    expect(settleInquiry({ status: "assigned", ownerId: null })).toEqual({ status: "new", ownerId: null });
  });

  it("leaves every other choice as made", () => {
    expect(settleInquiry({ status: "contacted", ownerId: null })).toEqual({ status: "contacted", ownerId: null });
    expect(settleInquiry({ status: "closed", ownerId: "s1" })).toEqual({ status: "closed", ownerId: "s1" });
    expect(settleInquiry({ status: "follow_up", ownerId: "s2" })).toEqual({ status: "follow_up", ownerId: "s2" });
  });
});

describe("filters", () => {
  it("default to open inquiries of every type", () => {
    expect(parseInquiryFilter(undefined)).toBe("open");
    expect(parseInquiryFilter("closed")).toBe("closed");
    expect(parseInquiryFilter("nope")).toBe("open");
    expect(parseInquiryType("business_sponsor")).toBe("business_sponsor");
    expect(parseInquiryType("x")).toBeNull();
    expect(isInquiryStatus("follow_up")).toBe(true);
    expect(isInquiryStatus("done")).toBe(false);
  });
});
