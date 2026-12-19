import "server-only";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db/client";
import { sendEmail } from "@/lib/email/send";
import { StaffCancelNoticeEmail } from "@/lib/email/templates/volunteer-jobs";
import { createLogger } from "@/lib/platform/log";
import { cascadeRemovals, type PartyMember } from "./party";
import { canTransition, transition, type RegistrationStatus } from "./registration";
import { eventLine } from "./signup-emails";

/*
 * What staff do to registrations from the portal (slice 6.6, 02 §5, §7).
 * Callers check the permission first (the portal actions do); every change
 * writes registration_status_history through set_registration_status and
 * the audit log with before and after.
 *   cancel:  volunteers.manage. Minors left without their adult go too.
 *   restore: agreements.manage. A cutoff removal back to confirmed, with a reason.
 *   intake:  volunteers.manage. Merge into a candidate, or keep separate.
 */

const log = createLogger("volunteer.staff");

export type StaffOpFailure = "not_found" | "not_allowed" | "reason_required" | "shift_full" | "review_closed" | "already_registered" | "not_a_candidate";

export class StaffOpError extends Error {
  constructor(readonly code: StaffOpFailure) {
    super(code);
  }
}

const ACTIVE: RegistrationStatus[] = ["incomplete", "awaiting_agreement", "confirmed", "checked_in"];

async function setStatus(id: string, from: RegistrationStatus, to: RegistrationStatus, staffId: string, reason: string): Promise<void> {
  const { data, error } = await db().rpc("set_registration_status", { p_registration: id, p_from: from, p_to: to, p_actor_kind: "staff", p_actor_staff: staffId, p_reason: reason });
  if (error) throw new Error(`status: ${error.message}`);
  // Someone else changed it first (the volunteer cancelled, a job ran).
  if (!data) throw new StaffOpError("not_allowed");
}

type PartyRow = {
  id: string;
  registrant_person_id: string;
  events: {
    id: string;
    starts_at: string;
    ends_at: string;
    timezone: string;
    venue_name: string | null;
    address: string | null;
    cutoff_offset: string;
    accompany_under_age: number;
    min_age: number | null;
    event_texts: { locale: string; title: string }[];
  };
  volunteer_registrations: {
    id: string;
    status: RegistrationStatus;
    is_minor: boolean;
    person: { id: string; first_name: string; last_name: string; email: string | null; birth_year: number | null } | null;
    registration_shifts: { shift_id: string }[];
  }[];
};

async function partyOf(registrationId: string): Promise<PartyRow> {
  const { data: reg } = await db().from("volunteer_registrations").select("party_id").eq("id", registrationId).maybeSingle();
  if (!reg) throw new StaffOpError("not_found");
  const { data, error } = await db()
    .from("volunteer_parties")
    .select(
      "id, registrant_person_id, events (id, starts_at, ends_at, timezone, venue_name, address, cutoff_offset, accompany_under_age, min_age, event_texts (locale, title)), volunteer_registrations (id, status, is_minor, person:people!volunteer_registrations_person_id_fkey (id, first_name, last_name, email, birth_year), registration_shifts (shift_id))",
    )
    .eq("id", reg.party_id)
    .single();
  if (error || !data) throw new Error(`party: ${error?.message}`);
  return data as unknown as PartyRow;
}

const fullName = (r: PartyRow["volunteer_registrations"][number]) => `${r.person?.first_name ?? ""} ${r.person?.last_name ?? ""}`.trim();

/**
 * Cancel one person. Minors who needed them as their accompanying adult are
 * cancelled too (02 §5.3), and the registrant is emailed with both lists.
 * Nothing is cancelled on Eventbrite.
 */
export async function cancelRegistration(input: { staffId: string; registrationId: string; reason?: string }): Promise<{ cancelled: string; cascaded: string[] }> {
  const party = await partyOf(input.registrationId);
  const target = party.volunteer_registrations.find((r) => r.id === input.registrationId)!;
  if (!canTransition(target.status, "cancelled")) throw new StaffOpError("not_allowed");

  const active = party.volunteer_registrations.filter((r) => ACTIVE.includes(r.status));
  const members: PartyMember[] = active.map((r) => ({
    key: r.id,
    firstName: r.person?.first_name ?? "",
    lastName: r.person?.last_name ?? "",
    email: r.person?.email ?? null,
    birthYear: r.is_minor ? (r.person?.birth_year ?? null) : null,
    shiftIds: r.registration_shifts.map((s) => s.shift_id),
    isRegistrant: r.person?.id === party.registrant_person_id,
  }));
  const event = { startsAt: new Date(party.events.starts_at), timezone: party.events.timezone, minAge: party.events.min_age, accompanyUnderAge: party.events.accompany_under_age };
  const cascade = cascadeRemovals(members, [target.id], event)
    .map((id) => active.find((r) => r.id === id)!)
    .filter((r) => canTransition(r.status, "cancelled"));

  const reason = input.reason?.trim() || "cancelled by staff";
  await setStatus(target.id, target.status, "cancelled", input.staffId, reason);
  for (const r of cascade) await setStatus(r.id, r.status, "cancelled", input.staffId, "cancelled with the adult accompanying them");
  await audit({
    actorStaffId: input.staffId,
    action: "registration.cancel",
    targetType: "volunteer_registration",
    targetId: target.id,
    before: { status: target.status },
    after: { status: "cancelled", reason, cascaded: cascade.map((r) => r.id) },
  });

  // Tell the registrant (and the person, if it isn't them).
  const line = eventLine(party.events as never);
  const registrant = party.volunteer_registrations.find((r) => r.person?.id === party.registrant_person_id)?.person;
  const recipients = new Map<string, string>();
  if (registrant?.email) recipients.set(registrant.email.toLowerCase(), registrant.first_name);
  if (target.person?.email && !target.is_minor) recipients.set(target.person.email.toLowerCase(), target.person.first_name);
  for (const [to, firstName] of recipients) {
    try {
      await sendEmail({ to, subject: `Sign-up cancelled: ${line.title}`, tag: "volunteer-cancel", body: StaffCancelNoticeEmail({ firstName, cancelled: [fullName(target)], cascaded: cascade.map(fullName), event: line }) });
    } catch (error) {
      log.error("cancel notice failed", { error });
    }
  }
  return { cancelled: fullName(target), cascaded: cascade.map(fullName) };
}

/**
 * The cutoff exception (02 §5.4): someone removed at the cutoff goes back to
 * confirmed, with a written reason kept on the registration, in its history
 * and in the audit log. Refused when one of their shifts has filled since.
 */
export async function restoreRegistration(input: { staffId: string; registrationId: string; reason: string }): Promise<void> {
  const { data: reg, error } = await db().from("volunteer_registrations").select("id, event_id, status, exception_reason, registration_shifts (shift_id)").eq("id", input.registrationId).maybeSingle();
  if (error) throw new Error(`registration: ${error.message}`);
  if (!reg) throw new StaffOpError("not_found");
  const check = transition(reg.status as RegistrationStatus, "confirmed", { kind: "staff", staffId: input.staffId }, input.reason);
  if (!check.ok) throw new StaffOpError(check.error.code === "reason_required" ? "reason_required" : "not_allowed");

  const shiftIds = reg.registration_shifts.map((s) => s.shift_id);
  if (shiftIds.length) {
    const [{ data: shifts }, { data: taken }] = await Promise.all([
      db().from("event_shifts").select("id, capacity").in("id", shiftIds),
      db().rpc("shift_spots_taken", { p_event_ids: [reg.event_id] }),
    ]);
    const takenBy = new Map((taken ?? []).map((t) => [t.shift_id, t.taken]));
    if ((shifts ?? []).some((s) => (takenBy.get(s.id) ?? 0) >= s.capacity)) throw new StaffOpError("shift_full");
  }

  const reason = check.entry.reason!;
  await setStatus(reg.id, reg.status as RegistrationStatus, "confirmed", input.staffId, reason);
  const { error: updateError } = await db().from("volunteer_registrations").update({ exception_reason: reason }).eq("id", reg.id);
  if (updateError) throw new Error(`exception reason: ${updateError.message}`);
  await audit({
    actorStaffId: input.staffId,
    action: "registration.exception",
    targetType: "volunteer_registration",
    targetId: reg.id,
    before: { status: reg.status, exception_reason: reg.exception_reason },
    after: { status: "confirmed", exception_reason: reason },
  });
}

// Intake review ---------------------------------------------------------------

export type IntakePerson = { id: string; name: string; email?: string | null; upcoming: number };

export type IntakeReview = {
  id: string;
  createdAt: string;
  eventTitle: string;
  orderId: string | null;
  person: IntakePerson | null;
  candidates: IntakePerson[];
};

export type CancelledOrder = { orderId: string; eventTitle: string; cancelledAt: string; ticketCount: number; registrantName: string | null; stillActive: number; partyId: string | null };

/** Open matches and unhandled cancellations, for one event when `eventId` is given. */
export async function intakeQueue(options: { withContact: boolean; eventId?: string }): Promise<{ reviews: IntakeReview[]; cancelled: CancelledOrder[] }> {
  let reviewQuery = db()
    .from("intake_review")
    .select("id, created_at, external_ref, person_id, candidate_person_ids, events (event_texts (locale, title))")
    .eq("status", "open");
  if (options.eventId) reviewQuery = reviewQuery.eq("event_id", options.eventId);
  const { data: reviews, error } = await reviewQuery.order("created_at");
  if (error) throw new Error(`intake: ${error.message}`);

  const ids = [...new Set((reviews ?? []).flatMap((r) => [r.person_id, ...r.candidate_person_ids].filter((id): id is string => Boolean(id))))];
  const fields = options.withContact ? "id, first_name, last_name, email" : "id, first_name, last_name";
  const { data: people } = ids.length ? await db().from("people").select(fields).in("id", ids) : { data: [] };
  const { data: regs } = ids.length
    ? await db().from("volunteer_registrations").select("person_id, events!inner (ends_at)").in("person_id", ids).in("status", ACTIVE).gte("events.ends_at", new Date().toISOString())
    : { data: [] };
  const upcoming = new Map<string, number>();
  for (const r of regs ?? []) upcoming.set(r.person_id, (upcoming.get(r.person_id) ?? 0) + 1);
  const toPerson = (id: string | null): IntakePerson | null => {
    const p = (people as { id: string; first_name: string; last_name: string; email?: string | null }[] | null)?.find((x) => x.id === id);
    if (!p) return null;
    return { id: p.id, name: `${p.first_name} ${p.last_name}`.trim(), ...(options.withContact ? { email: p.email ?? null } : {}), upcoming: upcoming.get(p.id) ?? 0 };
  };
  const title = (e: { event_texts: { locale: string; title: string }[] } | null) => e?.event_texts.find((t) => t.locale === "en")?.title ?? e?.event_texts[0]?.title ?? "";

  let orderQuery = db()
    .from("eventbrite_orders")
    .select("order_id, cancelled_at, ticket_count, party_id, events (event_texts (locale, title)), volunteer_parties (registrant:people!volunteer_parties_registrant_person_id_fkey (first_name, last_name), volunteer_registrations (status))")
    .not("cancelled_at", "is", null)
    .is("handled_at", null);
  if (options.eventId) orderQuery = orderQuery.eq("event_id", options.eventId);
  const { data: orders, error: orderError } = await orderQuery.order("cancelled_at");
  if (orderError) throw new Error(`cancelled orders: ${orderError.message}`);

  return {
    reviews: (reviews ?? []).map((r) => ({
      id: r.id,
      createdAt: r.created_at,
      eventTitle: title(r.events as never),
      orderId: r.external_ref,
      person: toPerson(r.person_id),
      candidates: r.candidate_person_ids.map(toPerson).filter((p): p is IntakePerson => p !== null),
    })),
    cancelled: (orders ?? []).map((o) => {
      const party = o.volunteer_parties as unknown as { registrant: { first_name: string; last_name: string } | null; volunteer_registrations: { status: RegistrationStatus }[] } | null;
      return {
        orderId: o.order_id,
        eventTitle: title(o.events as never),
        cancelledAt: o.cancelled_at!,
        ticketCount: o.ticket_count,
        registrantName: party?.registrant ? `${party.registrant.first_name} ${party.registrant.last_name}`.trim() : null,
        stillActive: party?.volunteer_registrations.filter((r) => ACTIVE.includes(r.status)).length ?? 0,
        partyId: o.party_id,
      };
    }),
  };
}

/** "Same person": fold the imported person into the one on file (merge_intake_person). */
export async function mergeIntake(input: { staffId: string; reviewId: string; intoPersonId: string }): Promise<void> {
  const { data, error } = await db().rpc("merge_intake_person", { p_review: input.reviewId, p_into: input.intoPersonId, p_staff: input.staffId });
  if (error) {
    const code = (["review_closed", "already_registered", "not_a_candidate"] as const).find((c) => error.message.includes(c));
    if (code) throw new StaffOpError(code);
    throw new Error(`merge: ${error.message}`);
  }
  await audit({ actorStaffId: input.staffId, action: "intake.merge", targetType: "intake_review", targetId: input.reviewId, before: { status: "open" }, after: data as never });
}

/** "Different people": close the review; both stay on file. */
export async function keepSeparate(input: { staffId: string; reviewId: string }): Promise<void> {
  const { data, error } = await db()
    .from("intake_review")
    .update({ status: "kept_separate", resolved_by: input.staffId, resolved_at: new Date().toISOString() })
    .eq("id", input.reviewId)
    .eq("status", "open")
    .select("id");
  if (error) throw new Error(`keep separate: ${error.message}`);
  if (!data?.length) throw new StaffOpError("review_closed");
  await audit({ actorStaffId: input.staffId, action: "intake.keep_separate", targetType: "intake_review", targetId: input.reviewId, before: { status: "open" }, after: { status: "kept_separate" } });
}

/** An order cancelled on Eventbrite has been dealt with here (or needs nothing). */
export async function markOrderHandled(input: { staffId: string; orderId: string }): Promise<void> {
  const { data, error } = await db()
    .from("eventbrite_orders")
    .update({ handled_at: new Date().toISOString(), handled_by: input.staffId })
    .eq("order_id", input.orderId)
    .not("cancelled_at", "is", null)
    .is("handled_at", null)
    .select("order_id");
  if (error) throw new Error(`handled: ${error.message}`);
  if (!data?.length) throw new StaffOpError("not_found");
  await audit({ actorStaffId: input.staffId, action: "eventbrite.order.handled", targetType: "eventbrite_order", targetId: input.orderId, before: { handled: false }, after: { handled: true } });
}
