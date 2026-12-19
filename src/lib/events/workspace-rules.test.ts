import { describe, expect, it } from "vitest";
import type { StaffMember } from "@/lib/permissions";
import { eventHome, eventTabs, EVENTS_SECTION_REQUIRES, tabHref } from "./workspace-rules";

const staff = (overrides: Partial<StaffMember> = {}): StaffMember => ({ id: "s1", active: true, isAdmin: false, permissions: [], ...overrides });

describe("event workspace tabs", () => {
  it("shows each tab only to the toggles that use it", () => {
    expect(eventTabs(staff({ permissions: ["events.manage"] }))).toEqual(["details", "photos"]);
    expect(eventTabs(staff({ permissions: ["events.publish"] }))).toEqual(["details", "links"]);
    expect(eventTabs(staff({ permissions: ["volunteers.manage"] }))).toEqual(["attendees", "checkIn", "closeout"]);
    expect(eventTabs(staff({ permissions: ["agreements.manage"] }))).toEqual(["attendees"]);
    expect(eventTabs(staff({ permissions: ["rosters.export"] }))).toEqual(["print"]);
    expect(eventTabs(staff({ isAdmin: true }))).toEqual(["details", "attendees", "checkIn", "print", "closeout", "photos", "links"]);
    expect(eventTabs(staff({ permissions: ["store.manage"] }))).toEqual([]);
  });

  it("links an event to the first tab the person can use", () => {
    expect(eventHome(staff({ permissions: ["events.manage", "volunteers.manage"] }), "e1")).toBe("/staff/events/e1");
    expect(eventHome(staff({ permissions: ["volunteers.manage"] }), "e1")).toBe("/staff/events/e1/attendees");
    expect(eventHome(staff({ permissions: ["reports.view"] }), "e1")).toBeNull();
    expect(tabHref("e1", "checkIn")).toBe("/staff/events/e1/check-in");
  });

  it("opens the Events section to every event toggle and to reports", () => {
    expect([...EVENTS_SECTION_REQUIRES].sort()).toEqual(["agreements.manage", "events.manage", "events.publish", "reports.view", "rosters.export", "volunteers.manage"]);
  });
});
