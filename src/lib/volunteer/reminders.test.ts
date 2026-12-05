import { describe, expect, it } from "vitest";
import { cutoffAt, dueForCutoff } from "./cutoff";
import { reminderDue, type ReminderState } from "./reminders";

// An event on Saturday 2027-03-20, 9:00 a.m. Central (CDT, UTC-5); cutoff 24 h before.
const startsAt = new Date("2027-03-20T14:00:00Z");
const cutoff = cutoffAt({ startsAt, cutoffOffsetHours: 24 });
const at = (iso: string) => new Date(iso);

const base: ReminderState = { status: "awaiting_agreement", createdAt: at("2027-03-01T15:00:00Z"), lastSentAt: null, finalSent: false, cutoffAt: cutoff };

describe("reminderDue (time travel, Central time)", () => {
  it("waits a week after sign-up for the first weekly reminder", () => {
    expect(reminderDue(base, at("2027-03-08T14:59:00Z"))).toBeNull();
    expect(reminderDue(base, at("2027-03-08T15:00:00Z"))).toBe("weekly");
  });

  it("repeats weekly from the last reminder", () => {
    const sent = { ...base, lastSentAt: at("2027-03-08T15:00:00Z") };
    expect(reminderDue(sent, at("2027-03-14T15:00:00Z"))).toBeNull();
    expect(reminderDue(sent, at("2027-03-15T15:00:00Z"))).toBe("weekly");
  });

  it("sends the final reminder in the last 26 hours before the cutoff, once", () => {
    // Cutoff is Friday 9:00 a.m. CDT; the final window opens Thursday 7:00 a.m. CDT (12:00Z),
    // wide enough that a once-a-day run fired anywhere in its hour can't miss it.
    expect(cutoff.toISOString()).toBe("2027-03-19T14:00:00.000Z");
    expect(reminderDue(base, at("2027-03-18T11:59:00Z"))).toBe("weekly");
    expect(reminderDue(base, at("2027-03-18T12:00:00Z"))).toBe("final");
    expect(reminderDue({ ...base, finalSent: true }, at("2027-03-18T20:00:00Z"))).toBeNull();
  });

  it("stops at the cutoff and for anyone who no longer has to act", () => {
    expect(reminderDue(base, at("2027-03-19T14:00:00Z"))).toBeNull();
    for (const status of ["confirmed", "cancelled", "removed_at_cutoff", "checked_in"]) {
      expect(reminderDue({ ...base, status }, at("2027-03-18T15:00:00Z"))).toBeNull();
    }
  });

  it("reminds people who haven't finished their own form too", () => {
    expect(reminderDue({ ...base, status: "incomplete" }, at("2027-03-18T15:00:00Z"))).toBe("final");
  });
});

describe("dueForCutoff (time travel)", () => {
  const regs = [
    { id: "a", status: "awaiting_agreement" as const },
    { id: "b", status: "incomplete" as const },
    { id: "c", status: "confirmed" as const },
    { id: "d", status: "cancelled" as const },
  ];
  it("removes nobody before the cutoff", () => {
    expect(dueForCutoff({ startsAt, cutoffOffsetHours: 24 }, regs, at("2027-03-19T13:59:59Z"))).toEqual([]);
  });
  it("removes only people who still had to act, at the cutoff", () => {
    expect(dueForCutoff({ startsAt, cutoffOffsetHours: 24 }, regs, at("2027-03-19T14:00:00Z")).map((r) => r.id)).toEqual(["a", "b"]);
  });
});
