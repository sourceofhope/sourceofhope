import "server-only";
import { db } from "@/lib/db/client";
import { intervalToHours } from "@/lib/db/public-events";
import type { Agreement, AgreementType } from "./agreements";
import { agreementPolicy } from "./agreement-library";
import { cutoffAt } from "./cutoff";
import type { RegistrationStatus } from "./registration";
import { agreementIndicator, statusesFor, type AgreementIndicator, type StatusFilter } from "./roster-rules";

/*
 * The portal roster (slice 6.6, spec §15): one event's registrations with
 * status, shifts and agreement indicator. Email and phone are selected only
 * when the caller has volunteers.contact (02 §7); without it they never
 * leave the database.
 */

export type RosterRow = {
  id: string;
  partyId: string;
  name: string;
  isMinor: boolean;
  isRegistrant: boolean;
  registrantName: string;
  status: RegistrationStatus;
  shiftIds: string[];
  agreement: AgreementIndicator;
  /** An Eventbrite RSVP whose buyer hasn't finished signing up yet. */
  unfinishedRsvp: boolean;
  exceptionReason: string | null;
  /** Present only with volunteers.contact. A minor's row shows the guardian's email. */
  contact?: { email: string | null; phone: string | null };
  /** The group's sign-up answers by question id, on the row of the person who signed the group up. */
  answers?: Record<string, string>;
};

export type Roster = {
  event: { id: string; title: string; startsAt: string; cutoffAt: string; shifts: { id: string; label: string; startsAt: string; capacity: number }[]; questions: { id: string; label: string }[] };
  rows: RosterRow[];
};

const titleOf = (texts: { locale: string; title: string }[]) => texts.find((t) => t.locale === "en")?.title ?? texts[0]?.title ?? "";

/** Events for the filter: the last 30 days and everything ahead, soonest first. */
type RegRow = {
  id: string;
  party_id: string;
  status: RegistrationStatus;
  is_minor: boolean;
  exception_reason: string | null;
  person: { id: string; first_name: string; last_name: string; email?: string | null; phone?: string | null } | null;
  guardian: { email?: string | null; phone?: string | null } | null;
  registration_shifts: { shift_id: string }[];
  volunteer_parties: { registrant_person_id: string; source: string; intake_finished_at: string | null };
};

export async function getRoster(eventId: string, options: { shiftId?: string | null; status?: StatusFilter | null; withContact: boolean }): Promise<Roster | null> {
  const { data: event, error: eventError } = await db()
    .from("events")
    .select("id, starts_at, cutoff_offset, required_agreements, event_texts (locale, title), event_shifts (id, label, starts_at, capacity), event_questions (id, position, label)")
    .eq("id", eventId)
    .maybeSingle();
  if (eventError) throw new Error(`roster event: ${eventError.message}`);
  if (!event) return null;

  const person = options.withContact ? "id, first_name, last_name, email, phone" : "id, first_name, last_name";
  const guardian = options.withContact ? "email, phone" : "id";
  let query = db()
    .from("volunteer_registrations")
    .select(
      `id, party_id, status, is_minor, exception_reason, person:people!volunteer_registrations_person_id_fkey (${person}), guardian:people!volunteer_registrations_guardian_person_id_fkey (${guardian}), registration_shifts (shift_id), volunteer_parties!inner (registrant_person_id, source, intake_finished_at)`,
    )
    .eq("event_id", eventId);
  const statuses = statusesFor(options.status ?? null);
  if (statuses) query = query.in("status", statuses as RegistrationStatus[]);
  const { data, error } = await query;
  if (error) throw new Error(`roster: ${error.message}`);
  let regs = (data ?? []) as unknown as RegRow[];
  if (options.shiftId) regs = regs.filter((r) => r.registration_shifts.some((s) => s.shift_id === options.shiftId));

  const personIds = regs.map((r) => r.person?.id).filter((id): id is string => Boolean(id));
  const { data: agreementRows, error: agreementError } = personIds.length
    ? await db().from("agreements").select("subject_person_id, type, status, completed_at, valid_until").in("subject_person_id", personIds)
    : { data: [], error: null };
  if (agreementError) throw new Error(`roster agreements: ${agreementError.message}`);
  const bySubject = new Map<string, Agreement[]>();
  for (const a of agreementRows ?? []) {
    const list = bySubject.get(a.subject_person_id) ?? [];
    list.push({ type: a.type as AgreementType, status: a.status as Agreement["status"], completedAt: a.completed_at ? new Date(a.completed_at) : null, validUntil: a.valid_until ? new Date(a.valid_until) : null });
    bySubject.set(a.subject_person_id, list);
  }

  // The registrant's name for each party (they may be on another page of the filter).
  const registrantIds = [...new Set(regs.map((r) => r.volunteer_parties.registrant_person_id))];
  const { data: registrants } = registrantIds.length ? await db().from("people").select("id, first_name, last_name").in("id", registrantIds) : { data: [] };
  const registrantName = new Map((registrants ?? []).map((p) => [p.id, `${p.first_name} ${p.last_name}`.trim()]));

  const startsAt = new Date(event.starts_at);
  const timing = { startsAt, requiredAgreements: event.required_agreements as AgreementType[] };
  const { always } = await agreementPolicy();
  const rows: RosterRow[] = regs.map((r) => ({
    id: r.id,
    partyId: r.party_id,
    name: `${r.person?.first_name ?? ""} ${r.person?.last_name ?? ""}`.trim(),
    isMinor: r.is_minor,
    isRegistrant: r.person?.id === r.volunteer_parties.registrant_person_id,
    registrantName: registrantName.get(r.volunteer_parties.registrant_person_id) ?? "",
    status: r.status,
    shiftIds: r.registration_shifts.map((s) => s.shift_id),
    agreement: agreementIndicator(r.person ? (bySubject.get(r.person.id) ?? []) : [], timing, always),
    unfinishedRsvp: r.volunteer_parties.source === "eventbrite_intake" && !r.volunteer_parties.intake_finished_at,
    exceptionReason: r.exception_reason,
    ...(options.withContact
      ? { contact: { email: (r.is_minor ? r.guardian?.email : r.person?.email) ?? null, phone: (r.is_minor ? r.guardian?.phone : r.person?.phone) ?? null } }
      : {}),
  }));
  // Sign-up answers (design review 2026-12-12), on each registrant's row.
  const partyIds = [...new Set(rows.map((r) => r.partyId))];
  if (event.event_questions.length && partyIds.length) {
    const { data: answers, error: answerError } = await db().from("party_answers").select("party_id, question_id, value").in("party_id", partyIds);
    if (answerError) throw new Error(`roster answers: ${answerError.message}`);
    const byParty = new Map<string, Record<string, string>>();
    for (const a of answers ?? []) byParty.set(a.party_id, { ...byParty.get(a.party_id), [a.question_id]: a.value });
    for (const row of rows) if (row.isRegistrant && byParty.has(row.partyId)) row.answers = byParty.get(row.partyId);
  }
  // Parties together, registrant first, then by name.
  rows.sort((a, b) => a.registrantName.localeCompare(b.registrantName) || a.partyId.localeCompare(b.partyId) || Number(b.isRegistrant) - Number(a.isRegistrant) || a.name.localeCompare(b.name));

  return {
    event: {
      id: event.id,
      title: titleOf(event.event_texts),
      startsAt: event.starts_at,
      cutoffAt: cutoffAt({ startsAt, cutoffOffsetHours: intervalToHours(event.cutoff_offset) }).toISOString(),
      shifts: [...event.event_shifts].sort((a, b) => a.starts_at.localeCompare(b.starts_at)).map((s) => ({ id: s.id, label: s.label, startsAt: s.starts_at, capacity: s.capacity })),
      questions: [...event.event_questions].sort((a, b) => a.position - b.position).map((q) => ({ id: q.id, label: q.label })),
    },
    rows,
  };
}
