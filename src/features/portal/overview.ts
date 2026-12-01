import "server-only";
import { db } from "@/lib/db/client";
import { hasPermission, type StaffMember } from "@/lib/permissions";

/*
 * The portal Overview (spec §15): today's and upcoming events with sign-up
 * and agreement counts, and the items that need attention. Counts only; no
 * names or contact details here. Each block appears only with its permission.
 */

export type OverviewEvent = {
  id: string;
  title: string;
  startsAt: string;
  status: string;
  signedUp: number;
  confirmed: number;
  pending: number;
};

export type Overview = {
  events: OverviewEvent[] | null;
  attention: { pendingAgreements: number | null; intakeReviews: number | null; newInquiries: number | null };
};

const ACTIVE = ["incomplete", "awaiting_agreement", "confirmed", "checked_in"];

export async function getOverview(staff: StaffMember, now = new Date()): Promise<Overview> {
  const seesEvents = ["events.manage", "events.publish", "volunteers.manage"].some((p) => hasPermission(staff, p as "events.manage"));
  const seesVolunteers = hasPermission(staff, "volunteers.manage") || hasPermission(staff, "agreements.manage");

  let events: OverviewEvent[] | null = null;
  let pendingAgreements: number | null = null;
  if (seesEvents || seesVolunteers) {
    const { data: rows, error } = await db()
      .from("events")
      .select("id, starts_at, status, event_texts (locale, title)")
      .gte("ends_at", now.toISOString())
      .in("status", ["draft", "published"])
      .order("starts_at")
      .limit(12);
    if (error) throw new Error(`overview events: ${error.message}`);
    const ids = (rows ?? []).map((r) => r.id);
    const { data: registrations, error: regError } = ids.length
      ? await db().from("volunteer_registrations").select("event_id, status").in("event_id", ids).in("status", ACTIVE)
      : { data: [], error: null };
    if (regError) throw new Error(`overview registrations: ${regError.message}`);
    const counts = new Map<string, { signedUp: number; confirmed: number; pending: number }>();
    for (const r of registrations ?? []) {
      const c = counts.get(r.event_id) ?? { signedUp: 0, confirmed: 0, pending: 0 };
      c.signedUp += 1;
      if (r.status === "confirmed" || r.status === "checked_in") c.confirmed += 1;
      else c.pending += 1;
      counts.set(r.event_id, c);
    }
    if (seesEvents) {
      events = (rows ?? []).map((r) => ({
        id: r.id,
        title: r.event_texts.find((t) => t.locale === "en")?.title ?? r.event_texts[0]?.title ?? "",
        startsAt: r.starts_at,
        status: r.status,
        ...(counts.get(r.id) ?? { signedUp: 0, confirmed: 0, pending: 0 }),
      }));
    }
    if (seesVolunteers) pendingAgreements = [...counts.values()].reduce((sum, c) => sum + c.pending, 0);
  }

  const count = async (table: "intake_review" | "inquiries", column: string, value: string) => {
    const { count: n, error } = await db().from(table).select("id", { count: "exact", head: true }).eq(column, value);
    if (error) throw new Error(`overview ${table}: ${error.message}`);
    return n ?? 0;
  };

  return {
    events,
    attention: {
      pendingAgreements,
      intakeReviews: hasPermission(staff, "volunteers.manage") ? await count("intake_review", "status", "open") : null,
      newInquiries: hasPermission(staff, "inquiries.manage") ? await count("inquiries", "status", "new") : null,
    },
  };
}
