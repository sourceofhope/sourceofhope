import { describe, expect, it } from "vitest";
import { activeCount, pendingPeople, remainingCapacity, samePerson } from "./intake-rules";

describe("remainingCapacity", () => {
  it("is the open spots across shifts less what unfinished RSVPs will bring", () => {
    expect(remainingCapacity([{ capacity: 10, taken: 4 }, { capacity: 5, taken: 5 }, { capacity: 3, taken: 4 }], 2, false)).toBe(4);
  });

  it("never goes below zero, and is zero once sign-up closes", () => {
    expect(remainingCapacity([{ capacity: 2, taken: 1 }], 5, false)).toBe(0);
    expect(remainingCapacity([{ capacity: 20, taken: 0 }], 0, true)).toBe(0);
  });
});

describe("pendingPeople", () => {
  it("counts each unfinished RSVP's party size, or the people on it if more", () => {
    expect(pendingPeople([{ partySize: 3, activePeople: 1 }, { partySize: 1, activePeople: 2 }, { partySize: null, activePeople: 1 }])).toBe(6);
  });

  it("ignores RSVPs released at the cutoff or cancelled", () => {
    expect(pendingPeople([{ partySize: 4, activePeople: 0 }])).toBe(0);
  });

  it("counts only places still held", () => {
    expect(activeCount(["incomplete", "cancelled", "removed_at_cutoff", "confirmed"])).toBe(2);
  });
});

describe("samePerson", () => {
  const stored = { firstName: "Rosa", lastName: "Diaz", email: "rosa@example.com" };

  it("matches the imported person whatever the capitals", () => {
    expect(samePerson(stored, { firstName: "rosa ", lastName: "DIAZ", email: "Rosa@Example.com" })).toBe(true);
  });

  it("treats a new name or a different email as someone else", () => {
    expect(samePerson(stored, { firstName: "Rosie", lastName: "Diaz", email: "rosa@example.com" })).toBe(false);
    expect(samePerson(stored, { firstName: "Rosa", lastName: "Diaz", email: "other@example.com" })).toBe(false);
  });

  it("lets a guest imported without an email add one", () => {
    expect(samePerson({ ...stored, email: null }, { firstName: "Rosa", lastName: "Diaz", email: "rosa@example.com" })).toBe(true);
  });
});
