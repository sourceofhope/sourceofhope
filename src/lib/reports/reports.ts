import "server-only";
import { db } from "@/lib/db/client";
import { periodRange, type GivingPeriod } from "@/lib/giving/ops";

/*
 * Operational reports (slice 7.4, reports.view): event outcomes and
 * volunteer hours for everyone with the toggle; giving breakdowns only for
 * staff who can also see giving (giving.view). Counted in Postgres.
 */

export type EventReportRow = {
  eventId: string;
  title: string;
  startsAt: string;
  signedUp: number;
  checkedIn: number;
  noShow: number;
  cancelled: number;
  removedAtCutoff: number;
  volunteerMinutes: number;
};

export type GivingReportRow = { key: string; payments: number; receivedCents: number; refundedCents: number };

const range = (period: GivingPeriod, now: Date) => {
  const r = periodRange(period, now);
  return { ...(r.from ? { p_from: r.from } : {}), ...(r.to ? { p_to: r.to } : {}) };
};

export async function eventReport(period: GivingPeriod, now: Date): Promise<EventReportRow[]> {
  const { data, error } = await db().rpc("report_events", range(period, now));
  if (error) throw new Error(`event report: ${error.message}`);
  return (data ?? []).map((r) => ({
    eventId: r.event_id,
    title: r.title,
    startsAt: r.starts_at,
    signedUp: r.signed_up,
    checkedIn: r.checked_in,
    noShow: r.no_show,
    cancelled: r.cancelled,
    removedAtCutoff: r.removed_at_cutoff,
    volunteerMinutes: Number(r.volunteer_minutes),
  }));
}

export async function givingReport(period: GivingPeriod, now: Date): Promise<{ designation: GivingReportRow[]; campaign: GivingReportRow[] }> {
  const { data, error } = await db().rpc("report_giving", range(period, now));
  if (error) throw new Error(`giving report: ${error.message}`);
  const rows = (data ?? []).map((r) => ({ dimension: r.dimension, row: { key: r.key, payments: r.payments, receivedCents: Number(r.received_cents), refundedCents: Number(r.refunded_cents) } }));
  return {
    designation: rows.filter((r) => r.dimension === "designation").map((r) => r.row),
    campaign: rows.filter((r) => r.dimension === "campaign").map((r) => r.row),
  };
}

/** Totals across an event report, for its last row. */
export function eventTotals(rows: EventReportRow[]): Omit<EventReportRow, "eventId" | "title" | "startsAt"> {
  return rows.reduce(
    (sum, r) => ({
      signedUp: sum.signedUp + r.signedUp,
      checkedIn: sum.checkedIn + r.checkedIn,
      noShow: sum.noShow + r.noShow,
      cancelled: sum.cancelled + r.cancelled,
      removedAtCutoff: sum.removedAtCutoff + r.removedAtCutoff,
      volunteerMinutes: sum.volunteerMinutes + r.volunteerMinutes,
    }),
    { signedUp: 0, checkedIn: 0, noShow: 0, cancelled: 0, removedAtCutoff: 0, volunteerMinutes: 0 },
  );
}

/** Minutes as hours with at most one decimal: 330 → "5.5". */
export const hours = (minutes: number) => String(Math.round((minutes / 60) * 10) / 10);
