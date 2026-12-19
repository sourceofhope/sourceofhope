import { describe, expect, it } from "vitest";
import type { StaffMember } from "@/lib/permissions";
import { currentSection, visibleSections } from "./sections";

const staff = (overrides: Partial<StaffMember> = {}): StaffMember => ({ id: "s1", active: true, isAdmin: false, permissions: [], ...overrides });
const keys = (member: StaffMember) => visibleSections(member).map((s) => s.key);

describe("visibleSections", () => {
  it("shows a new staff member nothing until they're given toggles", () => {
    expect(keys(staff())).toEqual([]);
  });

  it("puts everything about events under Events (design review 2026-12-12)", () => {
    for (const permission of ["events.manage", "rosters.export", "reports.view"] as const) {
      expect(keys(staff({ permissions: [permission] }))).toEqual(["events"]);
    }
    // These also open a tool.
    expect(keys(staff({ permissions: ["agreements.manage"] }))).toEqual(["events", "toolbox"]);
    expect(keys(staff({ permissions: ["volunteers.manage"] }))).toEqual(["events", "toolbox"]);
    expect(keys(staff({ permissions: ["events.publish"] }))).toEqual(["events", "toolbox"]);
  });

  it("shows the other sections to the toggles that grant them", () => {
    expect(keys(staff({ permissions: ["inquiries.manage"] }))).toEqual(["inquiries"]);
    expect(keys(staff({ permissions: ["store.manage"] }))).toEqual(["store"]);
    expect(keys(staff({ permissions: ["people.manage"] }))).toEqual(["people"]);
    // The giving report is the one place giving.view opens.
    expect(keys(staff({ permissions: ["giving.view"] }))).toEqual(["toolbox"]);
    // Contact alone adds columns to a roster the person can already open; it opens nothing by itself.
    expect(keys(staff({ permissions: ["volunteers.contact"] }))).toEqual([]);
  });

  it("shows admins everything and deactivated staff nothing", () => {
    expect(keys(staff({ isAdmin: true }))).toEqual(["events", "inquiries", "store", "people", "toolbox"]);
    expect(keys(staff({ active: false, isAdmin: true }))).toEqual([]);
  });
});

describe("currentSection", () => {
  it("matches the longest section path", () => {
    expect(currentSection("/staff")).toBeNull();
    expect(currentSection("/staff/events/abc/check-in")).toBe("events");
    expect(currentSection("/staff/toolbox/scanner")).toBe("toolbox");
    expect(currentSection("/staff/people")).toBe("people");
    expect(currentSection("/elsewhere")).toBeNull();
  });
});
