import "server-only";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db/client";
import type { RegistrationStatus } from "./registration";

/*
 * Event day (slice 6.7, spec §15, 02 §5.1). Callers check the permission
 * first (volunteers.manage); the database functions make each change in one
 * transaction and write registration_status_history.
 *   check in:  confirmed → checked_in, recorded in check_ins with who.
 *   undo:      the same staff member, within two minutes (the UI offers five seconds).
 *   closeout:  once the event has started; whoever is still confirmed is a no-show.
 */

export type EventDayFailure = "not_found" | "closed_out" | "already_checked_in" | "not_confirmed" | "not_checked_in" | "undo_expired" | "not_started" | "already_closed";

const FAILURES: readonly EventDayFailure[] = ["not_found", "closed_out", "already_checked_in", "not_confirmed", "not_checked_in", "undo_expired", "not_started", "already_closed"];

export class EventDayError extends Error {
  constructor(readonly code: EventDayFailure) {
    super(code);
  }
}

/** Map a database function's raised code to EventDayError; anything else is a real failure. */
function failure(what: string, message: string): Error {
  const code = FAILURES.find((f) => message === f || message.endsWith(`: ${f}`));
  return code ? new EventDayError(code) : new Error(`${what}: ${message}`);
}

export async function checkIn(staffId: string, registrationId: string): Promise<{ checkedInAt: string }> {
  const { data, error } = await db().rpc("check_in_registration", { p_registration: registrationId, p_staff: staffId });
  if (error) throw failure("check in", error.message);
  return { checkedInAt: (data as { checked_in_at: string }).checked_in_at };
}

export async function undoCheckIn(staffId: string, registrationId: string): Promise<void> {
  const { error } = await db().rpc("undo_check_in", { p_registration: registrationId, p_staff: staffId });
  if (error) throw failure("undo check-in", error.message);
}

export type CloseoutTotals = { noShows: number; checkedIn: number; cancelled: number; removedAtCutoff: number };

/** Close out an event: no-shows marked, totals returned, audited with them. */
export async function closeOut(staffId: string, eventId: string): Promise<CloseoutTotals> {
  const { data, error } = await db().rpc("close_out_event", { p_event: eventId, p_staff: staffId });
  if (error) throw failure("closeout", error.message);
  const raw = data as { no_shows: number; checked_in: number; cancelled: number; removed_at_cutoff: number };
  const totals = { noShows: raw.no_shows, checkedIn: raw.checked_in, cancelled: raw.cancelled, removedAtCutoff: raw.removed_at_cutoff };
  await audit({ actorStaffId: staffId, action: "event.closeout", targetType: "event", targetId: eventId, before: null, after: totals });
  return totals;
}

export type EventDayState = {
  startsAt: string;
  closedOutAt: string | null;
  counts: Record<RegistrationStatus, number>;
  /** Everyone expected on the day: confirmed plus already checked in. */
  expected: number;
};

/** Where an event stands on the day: counts by status and whether it's closed out. */
export async function eventDayState(eventId: string): Promise<EventDayState | null> {
  const [{ data: event, error: eventError }, { data: regs, error }] = await Promise.all([
    db().from("events").select("starts_at, closed_out_at").eq("id", eventId).maybeSingle(),
    db().from("volunteer_registrations").select("status").eq("event_id", eventId),
  ]);
  if (eventError) throw new Error(`event day: ${eventError.message}`);
  if (error) throw new Error(`event day counts: ${error.message}`);
  if (!event) return null;
  const counts = { incomplete: 0, awaiting_agreement: 0, confirmed: 0, removed_at_cutoff: 0, cancelled: 0, checked_in: 0, no_show: 0 } as Record<RegistrationStatus, number>;
  for (const r of regs ?? []) counts[r.status as RegistrationStatus] += 1;
  return { startsAt: event.starts_at, closedOutAt: event.closed_out_at, counts, expected: counts.confirmed + counts.checked_in };
}

/** When each person checked in, for the check-in list and the summary. */
export async function checkInTimes(registrationIds: string[]): Promise<Map<string, { at: string; by: string | null }>> {
  if (!registrationIds.length) return new Map();
  const { data, error } = await db().from("check_ins").select("registration_id, checked_in_at, checked_in_by").in("registration_id", registrationIds);
  if (error) throw new Error(`check-ins: ${error.message}`);
  return new Map((data ?? []).map((c) => [c.registration_id, { at: c.checked_in_at, by: c.checked_in_by }]));
}
