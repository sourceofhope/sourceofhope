import { TOOLBOX_REQUIRES } from "@/lib/events/toolbox-rules";
import { EVENTS_SECTION_REQUIRES } from "@/lib/events/workspace-rules";
import { hasPermission, type Requirement, type StaffMember } from "@/lib/permissions";

/*
 * The Staff Portal's sections (spec §15): the sidebar shows only what the
 * person can use. Hiding is a convenience; every page and action checks
 * the permission again on the server (02 §7).
 */

export type PortalSectionKey = "events" | "inquiries" | "store" | "people" | "toolbox";

export type PortalSection = { key: PortalSectionKey; href: string; requires: readonly Requirement[] | null };

/**
 * `requires`: any one of these is enough; null means every signed-in staff
 * member. Events holds everything about each event (design review
 * 2026-12-12); the Toolbox holds the small tools that aren't about one item.
 */
export const PORTAL_SECTIONS: readonly PortalSection[] = [
  { key: "events", href: "/staff/events", requires: EVENTS_SECTION_REQUIRES },
  { key: "inquiries", href: "/staff/inquiries", requires: ["inquiries.manage"] },
  { key: "store", href: "/staff/store", requires: ["store.manage"] },
  { key: "people", href: "/staff/people", requires: ["people.manage"] },
  { key: "toolbox", href: "/staff/toolbox", requires: TOOLBOX_REQUIRES },
];

export function visibleSections(staff: StaffMember): PortalSection[] {
  return PORTAL_SECTIONS.filter((section) => !section.requires || section.requires.some((r) => hasPermission(staff, r)));
}

/** The section a path belongs to, for marking the current link. */
export function currentSection(pathname: string): PortalSectionKey | null {
  const match = [...PORTAL_SECTIONS].sort((a, b) => b.href.length - a.href.length).find((s) => pathname === s.href || pathname.startsWith(`${s.href}/`));
  return match?.key ?? null;
}
