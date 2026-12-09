import { describe, expect, it } from "vitest";
import type { Agreement } from "./agreements";
import { agreementIndicator, eventDayDefault, matchesSearch, parseStatusFilter, rosterActions, statusesFor } from "./roster-rules";

const event = { startsAt: new Date("2026-12-20T16:00:00Z"), requiredAgreements: ["serving_hope_addendum"] as const };
const done = (type: Agreement["type"], validUntil = "2027-06-01T00:00:00Z"): Agreement => ({ type, status: "completed", completedAt: new Date("2026-06-01T00:00:00Z"), validUntil: new Date(validUntil) });

describe("agreementIndicator", () => {
  it("is on file only when every required agreement is signed and still valid at the event", () => {
    expect(agreementIndicator([done("general"), done("serving_hope_addendum")], event)).toBe("on_file");
    expect(agreementIndicator([done("general")], event)).toBe("none");
    expect(agreementIndicator([done("general"), done("serving_hope_addendum", "2026-12-01T00:00:00Z")], event)).toBe("none");
  });

  it("shows an envelope that's out, then a decline", () => {
    expect(agreementIndicator([done("general"), { type: "serving_hope_addendum", status: "delivered", completedAt: null, validUntil: null }], event)).toBe("pending");
    expect(agreementIndicator([{ type: "general", status: "declined", completedAt: null, validUntil: null }], event)).toBe("declined");
  });
});

describe("status filters", () => {
  it("maps waiting to the two statuses that still owe something, and rejects unknown values", () => {
    expect(statusesFor("waiting")).toEqual(["incomplete", "awaiting_agreement"]);
    expect(statusesFor("confirmed")).toEqual(["confirmed"]);
    expect(statusesFor(null)).toBeNull();
    expect(parseStatusFilter("removed_at_cutoff")).toBe("removed_at_cutoff");
    expect(parseStatusFilter("drop table")).toBeNull();
  });
});

describe("rosterActions", () => {
  it("offers resend only while waiting before the cutoff, and restore only after a cutoff removal", () => {
    expect(rosterActions("awaiting_agreement", true)).toEqual({ resend: true, cancel: true, restore: false });
    expect(rosterActions("awaiting_agreement", false).resend).toBe(false);
    expect(rosterActions("removed_at_cutoff", false)).toEqual({ resend: false, cancel: false, restore: true });
    expect(rosterActions("checked_in", true)).toEqual({ resend: false, cancel: false, restore: false });
  });
});

describe("eventDayDefault", () => {
  const now = new Date("2026-12-12T18:00:00Z");
  const at = (id: string, iso: string) => ({ id, startsAt: iso });
  it("opens the event happening today, even once it has started", () => {
    expect(eventDayDefault([at("past", "2026-12-01T17:00:00Z"), at("today", "2026-12-12T16:00:00Z"), at("next", "2026-12-19T16:00:00Z")], now)).toBe("today");
  });
  it("otherwise the latest that has started, else the next to come", () => {
    expect(eventDayDefault([at("past", "2026-12-01T17:00:00Z"), at("next", "2026-12-19T16:00:00Z")], now)).toBe("past");
    expect(eventDayDefault([at("next", "2026-12-19T16:00:00Z")], now)).toBe("next");
    expect(eventDayDefault([], now)).toBeNull();
  });
});

describe("matchesSearch", () => {
  it("ignores case and accents and matches every word", () => {
    expect(matchesSearch("José Núñez", "jose")).toBe(true);
    expect(matchesSearch("José Núñez", "nun jo")).toBe(true);
    expect(matchesSearch("José Núñez", "ana")).toBe(false);
    expect(matchesSearch("Ana Diaz", "  ")).toBe(true);
  });
});
