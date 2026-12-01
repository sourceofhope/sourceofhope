"use server";

import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth/guard";
import { checkIntegration, INTEGRATIONS, type IntegrationKey } from "@/lib/integrations";
import { PermissionError } from "@/lib/permissions";

/** Check one connection (slice 5.6). integrations.manage with a second factor; the check is audited. */
export async function runIntegrationCheck(key: IntegrationKey): Promise<{ ok: boolean; detail: string }> {
  if (!INTEGRATIONS.includes(key)) return { ok: false, detail: "invalid" };
  try {
    const { staff } = await requirePermission("integrations.manage");
    const result = await checkIntegration(key);
    await audit({ actorStaffId: staff.id, action: "integration.check", targetType: "integration", targetId: key, after: result });
    return result;
  } catch (error) {
    if (error instanceof PermissionError) return { ok: false, detail: "denied" };
    throw error;
  }
}
