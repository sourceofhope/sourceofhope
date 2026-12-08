"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/guard";
import { PermissionError, type Requirement } from "@/lib/permissions";
import { createLogger } from "@/lib/platform/log";
import { ResendError, resendReminder } from "@/lib/volunteer/jobs";
import { cancelRegistration, keepSeparate, markOrderHandled, mergeIntake, restoreRegistration, StaffOpError } from "@/lib/volunteer/staff-ops";
import { audit } from "@/lib/audit";

/*
 * Volunteers & Agreements actions (slice 6.6). Each checks its own toggle
 * on the server (02 §7), whatever the page showed:
 *   resend, restore: agreements.manage
 *   cancel, intake:  volunteers.manage
 */

const log = createLogger("portal.volunteers");

export type VolunteerActionError =
  | "denied"
  | "invalid"
  | "failed"
  | "not_found"
  | "not_allowed"
  | "reason_required"
  | "shift_full"
  | "review_closed"
  | "already_registered"
  | "not_a_candidate"
  | "not_waiting"
  | "closed"
  | "no_recipient";

export type VolunteerResult<T = unknown> = { ok: true; value?: T } | { ok: false; error: VolunteerActionError };

async function run<T>(requirement: Requirement, fn: (staffId: string) => Promise<T>): Promise<VolunteerResult<T>> {
  try {
    const { staff } = await requirePermission(requirement);
    const value = await fn(staff.id);
    revalidatePath("/staff/volunteers", "layout");
    revalidatePath("/staff");
    return { ok: true, value };
  } catch (error) {
    if (error instanceof PermissionError) return { ok: false, error: "denied" };
    if (error instanceof StaffOpError || error instanceof ResendError) return { ok: false, error: error.code };
    log.error("volunteer action failed", { error });
    return { ok: false, error: "failed" };
  }
}

const id = z.uuid();
const reason = z.string().trim().min(3).max(500);

export async function resendAgreement(registrationId: string): Promise<VolunteerResult> {
  if (!id.safeParse(registrationId).success) return { ok: false, error: "invalid" };
  return run("agreements.manage", async (staffId) => {
    const sent = await resendReminder(registrationId);
    await audit({ actorStaffId: staffId, action: "registration.resend", targetType: "volunteer_registration", targetId: registrationId, after: sent });
  });
}

export async function cancelVolunteer(registrationId: string, why?: string): Promise<VolunteerResult<{ cancelled: string; cascaded: string[] }>> {
  if (!id.safeParse(registrationId).success || (why && why.length > 500)) return { ok: false, error: "invalid" };
  return run("volunteers.manage", (staffId) => cancelRegistration({ staffId, registrationId, reason: why }));
}

export async function restoreVolunteer(registrationId: string, why: string): Promise<VolunteerResult> {
  if (!id.safeParse(registrationId).success) return { ok: false, error: "invalid" };
  const parsed = reason.safeParse(why);
  if (!parsed.success) return { ok: false, error: "reason_required" };
  return run("agreements.manage", (staffId) => restoreRegistration({ staffId, registrationId, reason: parsed.data }));
}

export async function mergeIntakePerson(reviewId: string, intoPersonId: string): Promise<VolunteerResult> {
  if (!id.safeParse(reviewId).success || !id.safeParse(intoPersonId).success) return { ok: false, error: "invalid" };
  return run("volunteers.manage", (staffId) => mergeIntake({ staffId, reviewId, intoPersonId }));
}

export async function keepIntakeSeparate(reviewId: string): Promise<VolunteerResult> {
  if (!id.safeParse(reviewId).success) return { ok: false, error: "invalid" };
  return run("volunteers.manage", (staffId) => keepSeparate({ staffId, reviewId }));
}

export async function markCancelledOrderHandled(orderId: string): Promise<VolunteerResult> {
  if (!/^[0-9A-Za-z_-]{1,64}$/.test(orderId)) return { ok: false, error: "invalid" };
  return run("volunteers.manage", (staffId) => markOrderHandled({ staffId, orderId }));
}
