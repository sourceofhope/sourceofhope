"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/guard";
import { hasPermission, PermissionError, type Requirement } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { createLogger } from "@/lib/platform/log";
import { checkIn, closeOut, EventDayError, undoCheckIn, type CloseoutTotals, type EventDayFailure } from "@/lib/volunteer/event-day";
import { saveExport } from "@/lib/volunteer/exports";
import { buildRosterPdf, buildSummaryCsv } from "@/lib/volunteer/roster-files";

/*
 * Event-day actions (slice 6.7). Each checks its own toggle on the server
 * (02 §7), whatever the page showed:
 *   check in, undo, closeout: volunteers.manage
 *   roster PDF, summary CSV:   rosters.export, with contact only if volunteers.contact too
 */

const log = createLogger("portal.event-day");

export type EventDayActionError = "denied" | "invalid" | "failed" | EventDayFailure;
export type EventDayResult<T = undefined> = { ok: true; value: T } | { ok: false; error: EventDayActionError };

const id = z.uuid();

async function run<T>(requirement: Requirement, fn: (staff: Awaited<ReturnType<typeof requirePermission>>["staff"]) => Promise<T>, revalidate = true): Promise<EventDayResult<T>> {
  try {
    const { staff } = await requirePermission(requirement);
    const value = await fn(staff);
    if (revalidate) revalidatePath("/staff/volunteers", "layout");
    return { ok: true, value };
  } catch (error) {
    if (error instanceof PermissionError) return { ok: false, error: "denied" };
    if (error instanceof EventDayError) return { ok: false, error: error.code };
    log.error("event-day action failed", { error });
    return { ok: false, error: "failed" };
  }
}

export async function checkInVolunteer(registrationId: string): Promise<EventDayResult<{ checkedInAt: string }>> {
  if (!id.safeParse(registrationId).success) return { ok: false, error: "invalid" };
  return run("volunteers.manage", (staff) => checkIn(staff.id, registrationId));
}

export async function undoVolunteerCheckIn(registrationId: string): Promise<EventDayResult> {
  if (!id.safeParse(registrationId).success) return { ok: false, error: "invalid" };
  return run("volunteers.manage", async (staff) => {
    await undoCheckIn(staff.id, registrationId);
    return undefined;
  });
}

export async function closeOutEvent(eventId: string): Promise<EventDayResult<CloseoutTotals>> {
  if (!id.safeParse(eventId).success) return { ok: false, error: "invalid" };
  return run("volunteers.manage", (staff) => closeOut(staff.id, eventId));
}

/** Printing the roster page: audited with the fields it shows (02 §7). */
export async function recordRosterPrint(eventId: string): Promise<EventDayResult> {
  if (!id.safeParse(eventId).success) return { ok: false, error: "invalid" };
  return run(
    "rosters.export",
    async (staff) => {
      await audit({ actorStaffId: staff.id, action: "roster.print", targetType: "event", targetId: eventId, after: { fields: hasPermission(staff, "volunteers.contact") ? ["contact"] : [] } });
      return undefined;
    },
    false,
  );
}

/** Make the roster PDF, keep it for 30 days, and return its id to download. */
export async function exportRosterPdf(eventId: string, shiftId: string | null): Promise<EventDayResult<{ id: string }>> {
  if (!id.safeParse(eventId).success || (shiftId !== null && !id.safeParse(shiftId).success)) return { ok: false, error: "invalid" };
  return run("rosters.export", async (staff) => {
    const file = await buildRosterPdf(eventId, { shiftId, withContact: hasPermission(staff, "volunteers.contact") });
    if (!file) throw new EventDayError("not_found");
    const saved = await saveExport({ staffId: staff.id, eventId, kind: "roster_pdf", ...file });
    return { id: saved.id };
  });
}

/** Make the closeout summary CSV, keep it for 30 days, and return its id to download. */
export async function exportSummaryCsv(eventId: string): Promise<EventDayResult<{ id: string }>> {
  if (!id.safeParse(eventId).success) return { ok: false, error: "invalid" };
  return run("rosters.export", async (staff) => {
    const file = await buildSummaryCsv(eventId, { withContact: hasPermission(staff, "volunteers.contact") });
    if (!file) throw new EventDayError("not_found");
    const saved = await saveExport({ staffId: staff.id, eventId, kind: "summary_csv", ...file });
    return { id: saved.id };
  });
}
