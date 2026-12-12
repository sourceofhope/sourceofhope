/**
 * Staff permissions (02 §7). Individual toggles; new staff start with none.
 * Admin grants every current and future permission. Authority comes from
 * the toggles, never from role names.
 *
 * Pure checks live here so they're testable anywhere; the server guard that
 * loads the signed-in staff member is in src/lib/auth/guard.ts.
 */

export const PERMISSION_KEYS = [
  "events.manage",
  "events.publish",
  "volunteers.manage",
  "volunteers.contact",
  "rosters.export",
  "agreements.manage",
  "giving.view",
  "inquiries.manage",
  "store.manage",
  "content.edit",
  "reports.view",
  "people.manage",
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];
/** What a check can ask for: a toggle, or admin itself. */
export type Requirement = PermissionKey | "admin";

export type StaffMember = {
  id: string;
  active: boolean;
  isAdmin: boolean;
  permissions: readonly PermissionKey[];
};

export function hasPermission(staff: StaffMember, requirement: Requirement): boolean {
  if (!staff.active) return false;
  if (staff.isAdmin) return true;
  return requirement !== "admin" && staff.permissions.includes(requirement);
}

export type Denial =
  | { status: 401; reason: "signed_out" }
  | { status: 403; reason: "inactive" }
  | { status: 403; reason: "missing_permission"; requirement: Requirement };

/** Decide whether a request may go ahead. */
export function checkPermission(staff: StaffMember | null, requirement: Requirement): { ok: true } | { ok: false; denial: Denial } {
  if (!staff) return { ok: false, denial: { status: 401, reason: "signed_out" } };
  if (!staff.active) return { ok: false, denial: { status: 403, reason: "inactive" } };
  if (!hasPermission(staff, requirement)) return { ok: false, denial: { status: 403, reason: "missing_permission", requirement } };
  return { ok: true };
}

export class PermissionError extends Error {
  constructor(readonly denial: Denial) {
    super(`Permission denied: ${denial.reason}`);
    this.name = "PermissionError";
  }
  get status() {
    return this.denial.status;
  }
}
