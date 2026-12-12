import { describe, expect, it } from "vitest";
import type { StaffMember } from "@/lib/permissions";
import { currentSection, visibleSections } from "./sections";

const staff = (overrides: Partial<StaffMember> = {}): StaffMember => ({ id: "s1", active: true, isAdmin: false, permissions: [], ...overrides });
const keys = (member: StaffMember) => visibleSections(member).map((s) => s.key);

describe("visibleSections", () => {
  it("shows a new staff member nothing until they're given toggles", () => {
    expect(keys(staff())).toEqual([]);
  });

  it("shows each section to the toggles that grant it", () => {
    expect(keys(staff({ permissions: ["events.manage"] }))).toEqual(["events"]);
    expect(keys(staff({ permissions: ["events.publish"] }))).toEqual(["events", "links"]);
    expect(keys(staff({ permissions: ["people.manage"] }))).toEqual(["people"]);
    expect(keys(staff({ permissions: ["volunteers.manage"] }))).toEqual(["volunteers"]);
    expect(keys(staff({ permissions: ["agreements.manage"] }))).toEqual(["volunteers"]);
    expect(keys(staff({ permissions: ["inquiries.manage"] }))).toEqual(["inquiries"]);
    expect(keys(staff({ permissions: ["store.manage"] }))).toEqual(["store"]);
    expect(keys(staff({ permissions: ["reports.view"] }))).toEqual(["reports"]);
    // The giving report is the one place giving.view opens.
    expect(keys(staff({ permissions: ["giving.view"] }))).toEqual(["reports"]);
    // Contact alone adds columns to a roster the person can already open; it opens nothing by itself.
    expect(keys(staff({ permissions: ["volunteers.contact"] }))).toEqual([]);
  });

  it("shows admins everything and deactivated staff nothing", () => {
    expect(keys(staff({ isAdmin: true }))).toEqual(["events", "volunteers", "links", "inquiries", "store", "reports", "people"]);
    expect(keys(staff({ active: false, isAdmin: true }))).toEqual([]);
  });
});

describe("currentSection", () => {
  it("matches the longest section path", () => {
    expect(currentSection("/staff")).toBeNull();
    expect(currentSection("/staff/events/abc/edit")).toBe("events");
    expect(currentSection("/staff/people")).toBe("people");
    expect(currentSection("/staff/volunteers/intake")).toBe("volunteers");
    expect(currentSection("/elsewhere")).toBeNull();
  });
});
