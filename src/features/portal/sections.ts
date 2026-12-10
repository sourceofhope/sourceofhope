import { hasPermission, type Requirement, type StaffMember } from "@/lib/permissions";

/*
 * The Staff Portal's sections (spec §15): the sidebar shows only what the
 * person can use. Hiding is a convenience; every page and action checks
 * the permission again on the server (02 §7).
 */

export type PortalSectionKey = "overview" | "events" | "volunteers" | "links" | "giving" | "inquiries" | "store" | "reports" | "people" | "audit" | "integrations" | "security";

export type PortalSection = { key: PortalSectionKey; href: string; requires: Requirement[] | null };

/** `requires`: any one of these is enough; null means every signed-in staff member. */
export const PORTAL_SECTIONS: readonly PortalSection[] = [
  { key: "overview", href: "/staff", requires: null },
  { key: "events", href: "/staff/events", requires: ["events.manage", "events.publish"] },
  { key: "volunteers", href: "/staff/volunteers", requires: ["volunteers.manage", "agreements.manage"] },
  { key: "links", href: "/staff/links", requires: ["events.publish"] },
  { key: "giving", href: "/staff/giving", requires: ["giving.view"] },
  { key: "inquiries", href: "/staff/inquiries", requires: ["inquiries.manage"] },
  { key: "store", href: "/staff/store", requires: ["store.manage"] },
  { key: "reports", href: "/staff/reports", requires: ["reports.view"] },
  { key: "people", href: "/staff/people", requires: ["people.manage"] },
  { key: "audit", href: "/staff/audit", requires: ["people.manage"] },
  { key: "integrations", href: "/staff/integrations", requires: ["integrations.manage"] },
  { key: "security", href: "/staff/security", requires: null },
];

export function visibleSections(staff: StaffMember): PortalSection[] {
  return PORTAL_SECTIONS.filter((section) => !section.requires || section.requires.some((r) => hasPermission(staff, r)));
}

/** The section a path belongs to, for marking the current link. */
export function currentSection(pathname: string): PortalSectionKey | null {
  const match = [...PORTAL_SECTIONS].sort((a, b) => b.href.length - a.href.length).find((s) => pathname === s.href || pathname.startsWith(`${s.href}/`));
  return match?.key ?? null;
}
