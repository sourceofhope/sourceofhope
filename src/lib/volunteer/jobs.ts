import "server-only";
import { db } from "@/lib/db/client";
import { intervalToHours } from "@/lib/db/public-events";
import { voidEnvelope } from "@/lib/docusign/client";
import { sendEmail } from "@/lib/email/send";
import { AgreementReminderEmail, CutoffNoticeEmail } from "@/lib/email/templates/volunteer-jobs";
import { issueLink } from "@/lib/links/tokens";
import { createLogger } from "@/lib/platform/log";
import { cutoffAt, dueForCutoff, linkExpiresAt } from "./cutoff";
import { isDocuSignConfigured } from "./docusign-config";
import { cascadeRemovals, type PartyMember } from "./party";
import { reminderDue } from "./reminders";
import type { RegistrationStatus } from "./registration";
import { docuSignConfig } from "./signing";
import { cutoffText, eventLine } from "./signup-emails";

/*
 * The volunteer jobs (slice 6.4, 02 §11). Both are idempotent: they act
 * only on registrations still waiting, and every action is recorded before
 * or as it happens, so a repeated run finds nothing left to do.
 */

const log = createLogger("jobs.volunteer");

type Row = {
  id: string;
  status: RegistrationStatus;
  is_minor: boolean;
  party_id: string;
  created_at: string;
  person: { id: string; first_name: string; last_name: string; email: string | null; birth_year: number | null } | null;
  guardian: { id: string; email: string | null } | null;
  registration_shifts: { shift_id: string }[];
  volunteer_parties: { registrant_person_id: string; source: string; intake_finished_at: string | null };
};

type EventRow = {
  id: string;
  starts_at: string;
  ends_at: string;
  timezone: string;
  cutoff_offset: string;
  venue_name: string | null;
  address: string | null;
  accompany_under_age: number;
  min_age: number | null;
  event_texts: { locale: string; title: string }[];
};

const ACTIVE: RegistrationStatus[] = ["incomplete", "awaiting_agreement", "confirmed", "checked_in"];

/** Published events whose cutoff falls within the window the jobs care about. */
async function eventsNear(now: Date, daysAhead: number): Promise<EventRow[]> {
  const { data, error } = await db()
    .from("events")
    .select("id, starts_at, ends_at, timezone, cutoff_offset, venue_name, address, accompany_under_age, min_age, event_texts (locale, title)")
    .eq("status", "published")
    .eq("ownership", "tsoh")
    .gte("ends_at", now.toISOString())
    .lte("starts_at", new Date(now.getTime() + daysAhead * 86_400_000).toISOString());
  if (error) throw new Error(`events: ${error.message}`);
  return (data ?? []) as EventRow[];
}

async function registrationsFor(eventId: string): Promise<Row[]> {
  const { data, error } = await db()
    .from("volunteer_registrations")
    .select(
      "id, status, is_minor, party_id, created_at, person:people!volunteer_registrations_person_id_fkey (id, first_name, last_name, email, birth_year), guardian:people!volunteer_registrations_guardian_person_id_fkey (id, email), registration_shifts (shift_id), volunteer_parties!inner (registrant_person_id, source, intake_finished_at)",
    )
    .eq("event_id", eventId)
    .in("status", ACTIVE);
  if (error) throw new Error(`registrations: ${error.message}`);
  return (data ?? []) as unknown as Row[];
}

const name = (r: Row) => `${r.person?.first_name ?? ""} ${r.person?.last_name ?? ""}`.trim();

async function setStatus(id: string, from: RegistrationStatus, to: RegistrationStatus, reason: string): Promise<boolean> {
  const { data, error } = await db().rpc("set_registration_status", { p_registration: id, p_from: from, p_to: to, p_actor_kind: "system", p_actor_staff: null as unknown as string, p_reason: reason });
  if (error) throw new Error(`status: ${error.message}`);
  return Boolean(data);
}

/**
 * At each event's cutoff: remove sign-ups still waiting, remove minors left
 * without an accompanying adult, void their unsigned envelopes, and tell
 * the people affected. Nothing is deleted (02 §5.1).
 */
export async function runCutoff(now = new Date()) {
  let removed = 0;
  let cascaded = 0;
  let voided = 0;
  let notices = 0;
  for (const event of await eventsNear(now, 8)) {
    const timing = { startsAt: new Date(event.starts_at), cutoffOffsetHours: intervalToHours(event.cutoff_offset) };
    const rows = await registrationsFor(event.id);
    const due = dueForCutoff(timing, rows, now);
    if (!due.length) continue;

    const partyEvent = { startsAt: timing.startsAt, timezone: event.timezone, minAge: event.min_age, accompanyUnderAge: event.accompany_under_age };
    const byParty = new Map<string, Row[]>();
    for (const r of rows) byParty.set(r.party_id, [...(byParty.get(r.party_id) ?? []), r]);

    for (const [partyId, members] of byParty) {
      const removedHere = due.filter((r) => r.party_id === partyId);
      if (!removedHere.length) continue;
      const party: PartyMember[] = members.map((r) => ({
        key: r.id,
        firstName: r.person?.first_name ?? "",
        lastName: r.person?.last_name ?? "",
        email: r.person?.email ?? null,
        birthYear: r.is_minor ? (r.person?.birth_year ?? null) : null,
        shiftIds: r.registration_shifts.map((s) => s.shift_id),
        isRegistrant: r.person?.id === r.volunteer_parties.registrant_person_id,
      }));
      const extra = cascadeRemovals(party, removedHere.map((r) => r.id), partyEvent);

      const removedNames: string[] = [];
      for (const r of removedHere) {
        if (!(await setStatus(r.id, r.status, "removed_at_cutoff", "agreement not signed by the cutoff"))) continue;
        removed++;
        removedNames.push(name(r));
      }
      const cascadedNames: string[] = [];
      for (const id of extra) {
        const r = members.find((m) => m.id === id)!;
        if (!(await setStatus(r.id, r.status, "removed_at_cutoff", "their accompanying adult was removed at the cutoff"))) continue;
        cascaded++;
        cascadedNames.push(name(r));
      }
      if (!removedNames.length && !cascadedNames.length) continue;

      // Void the unsigned envelopes of everyone removed.
      const personIds = [...removedHere, ...extra.map((id) => members.find((m) => m.id === id)!)].map((r) => r.person?.id).filter((id): id is string => Boolean(id));
      const { data: pending } = await db().from("agreements").select("id, envelope_id").in("subject_person_id", personIds).in("status", ["sent", "delivered"]);
      const config = await docuSignConfig();
      for (const envelopeId of new Set((pending ?? []).map((a) => a.envelope_id).filter((id): id is string => Boolean(id)))) {
        if (config) await voidEnvelope(config, envelopeId, "Not signed before the sign-up deadline");
        voided++;
      }
      if (pending?.length) await db().from("agreements").update({ status: "voided" }).in("id", pending.map((a) => a.id));

      // Tell the registrant (and anyone removed with their own email).
      const line = eventLine(event as never);
      const recipients = new Map<string, string>();
      const registrant = members.find((m) => m.person?.id === m.volunteer_parties.registrant_person_id);
      if (registrant?.person?.email) recipients.set(registrant.person.email, registrant.person.first_name);
      for (const r of removedHere) if (r.person?.email) recipients.set(r.person.email, r.person.first_name);
      for (const [to, firstName] of recipients) {
        try {
          await sendEmail({ to, subject: `Sign-up released: ${line.title}`, tag: "volunteer-cutoff", body: CutoffNoticeEmail({ firstName, removed: removedNames, cascaded: cascadedNames, event: line }) });
          notices++;
        } catch (error) {
          log.error("cutoff notice failed", { error });
        }
      }
    }
  }
  return { removed, cascaded, voided, notices };
}

type ReminderTarget = {
  /** Groups reminders into one email per recipient and action. */
  key: string;
  to: string | null | undefined;
  action: "sign" | "finish" | "guardian";
  purpose: "sign" | "guardian" | "complete" | "finish";
  subject: { type: string; id: string };
};

/**
 * Who a waiting registration's reminder goes to, and which link it carries.
 * The registrant signs for themselves and the minors they sign for; other
 * adults finish their own sign-up; a minor's guardian reviews and signs; an
 * unfinished Eventbrite RSVP goes to its buyer. Null when nothing can be
 * sent (signing isn't connected, or a guest waits on their buyer).
 * Shared by the reminder job and the portal's Resend (slice 6.6).
 */
async function reminderTarget(r: Row, signingAvailable: boolean): Promise<ReminderTarget | null> {
  const registrantId = r.volunteer_parties.registrant_person_id;
  const isRegistrantSide = r.person?.id === registrantId || (r.is_minor && r.guardian?.id === registrantId);
  // An Eventbrite RSVP not yet finished (6.5): the buyer gets the finish link; their guests wait for them.
  const unfinishedRsvp = r.volunteer_parties.source === "eventbrite_intake" && !r.volunteer_parties.intake_finished_at;
  if (unfinishedRsvp) {
    if (r.person?.id !== registrantId) return null;
    return { key: `${r.party_id}:finish-rsvp`, to: r.person?.email, action: "finish", purpose: "finish", subject: { type: "party", id: r.party_id } };
  }
  if (r.status === "awaiting_agreement" && !signingAvailable) return null;
  if (isRegistrantSide) {
    const registrant = (await db().from("people").select("email").eq("id", registrantId).single()).data;
    return { key: `${r.party_id}:sign`, to: registrant?.email, action: "sign", purpose: "sign", subject: { type: "party", id: r.party_id } };
  }
  if (r.is_minor) return { key: `${r.id}:guardian`, to: r.guardian?.email, action: "guardian", purpose: "guardian", subject: { type: "registration", id: r.id } };
  return { key: `${r.id}:finish`, to: r.person?.email, action: "finish", purpose: "complete", subject: { type: "registration", id: r.id } };
}

/** Weekly and final reminders that are due (02 §5.4). Each is claimed in reminders_sent before it's sent. */
export async function runReminders(now = new Date()) {
  let sent = 0;
  const signingAvailable = isDocuSignConfigured();
  for (const event of await eventsNear(now, 60)) {
    const timing = { startsAt: new Date(event.starts_at), endsAt: new Date(event.ends_at), cutoffOffsetHours: intervalToHours(event.cutoff_offset) };
    const cutoff = cutoffAt(timing);
    if (now >= cutoff) continue;
    const waiting = (await registrationsFor(event.id)).filter((r) => r.status === "incomplete" || r.status === "awaiting_agreement");
    if (!waiting.length) continue;
    const { data: history } = await db().from("reminders_sent").select("registration_id, kind, sent_at").in("registration_id", waiting.map((r) => r.id));

    // One email per recipient and action: the registrant signs for themselves and their minors.
    const batches = new Map<string, { to: string; action: "sign" | "finish" | "guardian"; purpose: "sign" | "guardian" | "complete" | "finish"; subject: { type: string; id: string }; regs: Row[]; kind: "weekly" | "final" }>();
    for (const r of waiting) {
      const sentForThis = (history ?? []).filter((h) => h.registration_id === r.id);
      const lastSentAt = sentForThis.length ? new Date(Math.max(...sentForThis.map((h) => new Date(h.sent_at).getTime()))) : null;
      const kind = reminderDue({ status: r.status, createdAt: new Date(r.created_at), lastSentAt, finalSent: sentForThis.some((h) => h.kind === "final"), cutoffAt: cutoff }, now);
      if (!kind) continue;
      const batch = await reminderTarget(r, signingAvailable);
      if (!batch?.to) continue;
      const existing = batches.get(batch.key);
      if (existing) existing.regs.push(r);
      else batches.set(batch.key, { to: batch.to, action: batch.action, purpose: batch.purpose, subject: batch.subject, regs: [r], kind });
    }

    const line = eventLine(event as never);
    for (const batch of batches.values()) {
      // Claim first: a second run the same day hits the unique key and sends nothing.
      const { error } = await db().from("reminders_sent").insert(batch.regs.map((r) => ({ registration_id: r.id, kind: batch.kind })));
      if (error) continue;
      const purpose = batch.purpose;
      const url = await issueLink({ purpose, subjectType: batch.subject.type, subjectId: batch.subject.id, expiresAt: linkExpiresAt(purpose, { issuedAt: now, event: timing }) });
      try {
        await sendEmail({
          to: batch.to,
          subject: batch.kind === "final" ? `Last reminder: ${line.title}` : `Reminder: ${line.title}`,
          tag: "volunteer-reminder",
          body: AgreementReminderEmail({ kind: batch.kind, names: batch.regs.map(name).join(", "), event: line, url, cutoff: cutoffText(event as never), action: batch.action }),
        });
        sent++;
      } catch (error) {
        // Release the claim so the next run tries again.
        await db().from("reminders_sent").delete().in("registration_id", batch.regs.map((r) => r.id)).eq("kind", batch.kind).gte("sent_at", now.toISOString().slice(0, 10));
        log.error("reminder failed", { error });
      }
    }
  }
  return { sent };
}

export type ResendFailure = "not_waiting" | "closed" | "no_recipient";

export class ResendError extends Error {
  constructor(readonly code: ResendFailure) {
    super(code);
  }
}

/**
 * The portal's Resend (slice 6.6): the same email and link the next
 * reminder would send, now. Not recorded in reminders_sent, so the weekly
 * schedule carries on. Returns who it went to (a role, not an address) for
 * the audit log.
 */
export async function resendReminder(registrationId: string, now = new Date()): Promise<{ action: ReminderTarget["action"]; recipient: "registrant" | "guardian" | "volunteer" }> {
  const { data: reg, error } = await db().from("volunteer_registrations").select("event_id").eq("id", registrationId).maybeSingle();
  if (error) throw new Error(`registration: ${error.message}`);
  if (!reg) throw new ResendError("not_waiting");
  const { data: event, error: eventError } = await db()
    .from("events")
    .select("id, starts_at, ends_at, timezone, cutoff_offset, venue_name, address, accompany_under_age, min_age, event_texts (locale, title)")
    .eq("id", reg.event_id)
    .single();
  if (eventError || !event) throw new Error(`event: ${eventError?.message}`);
  const timing = { startsAt: new Date(event.starts_at), endsAt: new Date(event.ends_at), cutoffOffsetHours: intervalToHours(event.cutoff_offset) };
  if (now >= cutoffAt(timing)) throw new ResendError("closed");
  const r = (await registrationsFor(event.id)).find((x) => x.id === registrationId);
  if (!r || (r.status !== "incomplete" && r.status !== "awaiting_agreement")) throw new ResendError("not_waiting");
  const target = await reminderTarget(r, isDocuSignConfigured());
  if (!target?.to) throw new ResendError("no_recipient");
  const url = await issueLink({ purpose: target.purpose, subjectType: target.subject.type, subjectId: target.subject.id, expiresAt: linkExpiresAt(target.purpose, { issuedAt: now, event: timing }) });
  const line = eventLine(event as never);
  await sendEmail({
    to: target.to,
    subject: `Reminder: ${line.title}`,
    tag: "volunteer-reminder",
    body: AgreementReminderEmail({ kind: "weekly", names: name(r), event: line, url, cutoff: cutoffText(event as never), action: target.action }),
  });
  const recipient = target.action === "guardian" ? "guardian" : target.subject.type === "party" ? "registrant" : "volunteer";
  return { action: target.action, recipient };
}
