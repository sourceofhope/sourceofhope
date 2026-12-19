import { hasPermission, type Requirement, type StaffMember } from "@/lib/permissions";

/* The Staff Portal's Toolbox (design review 2026-12-12): small tools that aren't about one item. */

export const TOOLS = ["scanner", "links", "agreements", "giving"] as const;
export type Tool = (typeof TOOLS)[number];

export const TOOL_REQUIRES: Record<Tool, Requirement> = {
  // Party check-in codes open check-in, which needs volunteers.manage.
  scanner: "volunteers.manage",
  links: "events.publish",
  // The agreement library events pick from (design review 2026-12-12).
  agreements: "agreements.manage",
  giving: "giving.view",
};

export const toolHref = (tool: Tool) => `/staff/toolbox/${tool}`;

export const visibleTools = (staff: StaffMember): Tool[] => TOOLS.filter((tool) => hasPermission(staff, TOOL_REQUIRES[tool]));

export const TOOLBOX_REQUIRES: readonly Requirement[] = Object.values(TOOL_REQUIRES);
