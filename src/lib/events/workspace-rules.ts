import { hasPermission, type Requirement, type StaffMember } from "@/lib/permissions";

/*
 * An event's workspace in the Staff Portal (design review 2026-12-12):
 * everything about one event lives under /staff/events/:id, one tab per
 * job. Each tab shows only to the toggles that can use it; every page and
 * action checks again on the server.
 */

export const EVENT_TABS = ["details", "attendees", "checkIn", "print", "closeout", "photos", "links"] as const;
export type EventTab = (typeof EVENT_TABS)[number];

/** Any one of these opens the tab. */
export const TAB_REQUIRES: Record<EventTab, readonly Requirement[]> = {
  details: ["events.manage", "events.publish"],
  attendees: ["volunteers.manage", "agreements.manage"],
  checkIn: ["volunteers.manage"],
  print: ["rosters.export"],
  closeout: ["volunteers.manage"],
  // The event's album on its program's page (design review 2026-12-12).
  photos: ["events.manage"],
  links: ["events.publish"],
};

const SEGMENT: Record<EventTab, string> = { details: "", attendees: "/attendees", checkIn: "/check-in", print: "/print", closeout: "/closeout", photos: "/photos", links: "/links" };

export const tabHref = (eventId: string, tab: EventTab) => `/staff/events/${eventId}${SEGMENT[tab]}`;

export function eventTabs(staff: StaffMember): EventTab[] {
  return EVENT_TABS.filter((tab) => TAB_REQUIRES[tab].some((r) => hasPermission(staff, r)));
}

/** Who can open the Events section at all: anyone with any event tab, or the reports group action. */
export const EVENTS_SECTION_REQUIRES: readonly Requirement[] = [...new Set([...Object.values(TAB_REQUIRES).flat(), "reports.view"])] as Requirement[];

/** Where an event's name links to in the Events list: the first tab the person can use. */
export function eventHome(staff: StaffMember, eventId: string): string | null {
  const first = eventTabs(staff)[0];
  return first ? tabHref(eventId, first) : null;
}

/** Most events one group download takes, so a file stays quick to build. */
export const MAX_SELECTED = 50;
