"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth/guard";
import { PermissionError } from "@/lib/permissions";
import { createLogger } from "@/lib/platform/log";
import { checkInParty, scanParty, type PartyCheckInResult, type ScannedParty } from "@/lib/volunteer/party-checkin";

/* Party check-in from a scanned code (design review 2026-12-12). volunteers.manage, checked here whatever the page showed. */

const log = createLogger("portal.scan");
const code = z.string().min(10).max(120);

export type ScanResult<T> = { ok: true; value: T } | { ok: false; error: "denied" | "unknown" | "failed" };

export async function lookUpParty(raw: string): Promise<ScanResult<ScannedParty>> {
  if (!code.safeParse(raw).success) return { ok: false, error: "unknown" };
  try {
    await requirePermission("volunteers.manage");
    const party = await scanParty(raw);
    return party ? { ok: true, value: party } : { ok: false, error: "unknown" };
  } catch (error) {
    if (error instanceof PermissionError) return { ok: false, error: "denied" };
    log.error("scan lookup failed", { error });
    return { ok: false, error: "failed" };
  }
}

export async function checkInScannedParty(raw: string): Promise<ScanResult<PartyCheckInResult>> {
  if (!code.safeParse(raw).success) return { ok: false, error: "unknown" };
  try {
    const { staff } = await requirePermission("volunteers.manage");
    const result = await checkInParty(staff.id, raw);
    if (!result) return { ok: false, error: "unknown" };
    // Each check-in is recorded by check_in_registration; this notes that it came from a scan.
    await audit({ actorStaffId: staff.id, action: "party.check_in", targetType: "party", targetId: raw.split(".")[0], after: { checkedIn: result.checkedIn.length, notReady: result.notReady.length } });
    revalidatePath("/staff/events", "layout");
    return { ok: true, value: result };
  } catch (error) {
    if (error instanceof PermissionError) return { ok: false, error: "denied" };
    log.error("party check-in failed", { error });
    return { ok: false, error: "failed" };
  }
}
