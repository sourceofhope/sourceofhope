import { describe, expect, it } from "vitest";
import type { StaffMember } from "@/lib/permissions";
import { currentSection, visibleSections } from "./sections";

const staff = (overrides: Partial<StaffMember> = {}): StaffMember => ({ id: "s1", active: true, isAdmin: false, permissions: [], ...overrides });
const keys = (member: StaffMember) => visibleSections(member).map((s) => s.key);

describe("visibleSections", () => {
  it("shows a new staff member only the overview and their security settings", () => {
    expect(keys(staff())).toEqual(["overview", "security"]);
  });

  it("shows each section to the toggles that grant it", () => {
    expect(keys(staff({ permissions: ["events.manage"] }))).toEqual(["overview", "events", "security"]);
    expect(keys(staff({ permissions: ["events.publish"] }))).toEqual(["overview", "events", "links", "security"]);
    expect(keys(staff({ permissions: ["people.manage"] }))).toEqual(["overview", "people", "audit", "security"]);
    expect(keys(staff({ permissions: ["integrations.manage"] }))).toEqual(["overview", "integrations", "security"]);
    expect(keys(staff({ permissions: ["volunteers.manage"] }))).toEqual(["overview", "volunteers", "security"]);
    expect(keys(staff({ permissions: ["agreements.manage"] }))).toEqual(["overview", "volunteers", "security"]);
    expect(keys(staff({ permissions: ["giving.view"] }))).toEqual(["overview", "giving", "security"]);
    expect(keys(staff({ permissions: ["inquiries.manage"] }))).toEqual(["overview", "inquiries", "security"]);
    expect(keys(staff({ permissions: ["store.manage"] }))).toEqual(["overview", "store", "security"]);
    expect(keys(staff({ permissions: ["reports.view"] }))).toEqual(["overview", "reports", "security"]);
    // Contact alone adds columns to a roster the person can already open; it opens nothing by itself.
    expect(keys(staff({ permissions: ["volunteers.contact"] }))).toEqual(["overview", "security"]);
  });

  it("shows admins everything and deactivated staff nothing beyond the basics", () => {
    expect(keys(staff({ isAdmin: true }))).toEqual(["overview", "events", "volunteers", "links", "giving", "inquiries", "store", "reports", "people", "audit", "integrations", "security"]);
    expect(keys(staff({ active: false, isAdmin: true }))).toEqual(["overview", "security"]);
  });
});

describe("currentSection", () => {
  it("matches the longest section path", () => {
    expect(currentSection("/staff")).toBe("overview");
    expect(currentSection("/staff/events/abc/edit")).toBe("events");
    expect(currentSection("/staff/people")).toBe("people");
    expect(currentSection("/staff/volunteers/intake")).toBe("volunteers");
    expect(currentSection("/staff/giving/monthly/abc")).toBe("giving");
    expect(currentSection("/elsewhere")).toBeNull();
  });
});
