import type { PermissionKey } from "@/lib/permissions";

/** Toggles grouped by area for People & Access (spec §15). */
export const PERMISSION_GROUPS: readonly { key: "events" | "volunteers" | "giving" | "site" | "access"; permissions: readonly PermissionKey[] }[] = [
  { key: "events", permissions: ["events.manage", "events.publish"] },
  { key: "volunteers", permissions: ["volunteers.manage", "volunteers.contact", "rosters.export", "agreements.manage"] },
  { key: "giving", permissions: ["giving.view", "inquiries.manage", "store.manage"] },
  { key: "site", permissions: ["content.edit", "reports.view"] },
  { key: "access", permissions: ["people.manage", "integrations.manage"] },
];
