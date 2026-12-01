"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/guard";
import { db } from "@/lib/db/client";
import { PermissionError, PERMISSION_KEYS, type PermissionKey } from "@/lib/permissions";
import { createLogger } from "@/lib/platform/log";
import { deactivateStaff, inviteStaff, PeopleError, setAdmin, setPermissions } from "@/lib/staff/people";

/*
 * People & Access actions (slice 5.2). The operations in src/lib/staff
 * check people.manage (or admin) with a second factor and write the audit
 * log; these wrap them for forms and map failures to plain results.
 */

const log = createLogger("portal.people");

export type PeopleResult = { ok: true } | { ok: false; error: "denied" | "second_factor" | "last_admin" | "already_staff" | "invalid" | "failed" };

async function run(fn: () => Promise<unknown>): Promise<PeopleResult> {
  try {
    await fn();
    revalidatePath("/staff/people", "layout");
    return { ok: true };
  } catch (error) {
    if (error instanceof PermissionError) return { ok: false, error: error.denial.reason === "second_factor_required" ? "second_factor" : "denied" };
    if (error instanceof PeopleError) return { ok: false, error: error.code === "last_admin" || error.code === "already_staff" ? error.code : "failed" };
    log.error("people action failed", { error });
    return { ok: false, error: "failed" };
  }
}

const inviteSchema = z.object({ name: z.string().trim().min(1).max(80), email: z.email().max(254) });

export async function invite(input: { name: string; email: string }): Promise<PeopleResult> {
  const parsed = inviteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  return run(() => inviteStaff({ ...parsed.data, permissions: [] }));
}

/** Turn one toggle on or off; the rest stay as they are. */
export async function togglePermission(staffId: string, key: PermissionKey, on: boolean): Promise<PeopleResult> {
  if (!PERMISSION_KEYS.includes(key) || !z.uuid().safeParse(staffId).success) return { ok: false, error: "invalid" };
  return run(async () => {
    await requirePermission("people.manage");
    const { data } = await db().from("staff_permissions").select("permission_key").eq("staff_id", staffId);
    const current = new Set((data ?? []).map((r) => r.permission_key as PermissionKey));
    if (on) current.add(key);
    else current.delete(key);
    await setPermissions(staffId, [...current]);
  });
}

export async function toggleAdmin(staffId: string, on: boolean): Promise<PeopleResult> {
  if (!z.uuid().safeParse(staffId).success) return { ok: false, error: "invalid" };
  return run(() => setAdmin(staffId, on));
}

export async function deactivate(staffId: string): Promise<PeopleResult> {
  if (!z.uuid().safeParse(staffId).success) return { ok: false, error: "invalid" };
  return run(() => deactivateStaff(staffId));
}
