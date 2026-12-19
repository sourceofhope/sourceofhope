import "server-only";
import { partyCheckInSvg } from "./party-checkin";
import { db } from "@/lib/db/client";
import { intervalToHours } from "@/lib/db/public-events";
import type { LinkSession } from "@/lib/links/session";
import { cutoffAt, isPastCutoff } from "./cutoff";
import { isDocuSignConfigured } from "./docusign-config";
import { cascadeRemovals, type PartyMember } from "./party";
import { canTransition, type RegistrationStatus } from "./registration";

/*
 * What an emailed link may see and do (slice 6.2, spec §9.6):
 *  - manage (the registrant): everyone's status, change shifts, cancel;
 *  - complete (an adult added to a party): confirm details;
 *  - guardian (a parent or guardian outside the party): review and agree.
 * The link session names one party or registration; nothing else is reachable.
 */

export type LinkPerson = {
  registrationId: string;
  firstName: string;
  lastName: string;
  status: RegistrationStatus;
  isMinor: boolean;
  isRegistrant: boolean;
  shiftIds: string[];
};

export type LinkShift = { id: string; label: string; startsAt: string; endsAt: string; capacity: number; taken: number };

export type LinkView = {
  purpose: "manage" | "sign" | "complete" | "guardian" | "finish";
  /** DocuSign is connected and someone this link covers still has to sign. */
  canSign: boolean;
  event: { slug: string; title: string; startsAt: string; endsAt: string; venueName: string | null; address: string | null; cutoffAt: string; closed: boolean };
  shifts: LinkShift[];
  people: LinkPerson[];
  /** complete/guardian: the one registration this link is for. */
  subjectRegistrationId: string | null;
  registrantName: string;
  /** finish links for an Eventbrite RSVP (6.5): who was imported, to prefill the normal sign-up. */
  intake: LinkIntake | null;
  /** manage and sign links: the party's check-in QR as SVG (design review 2026-12-12). */
  checkInQrSvg: string | null;
};

export type LinkIntake = {
  /** Tickets on the RSVP, named or not: the group size to fill in. */
  partySize: number;
  finished: boolean;
  people: { registrationId: string; firstName: string; lastName: string; email: string; isRegistrant: boolean }[];
};

export class LinkFlowError extends Error {
  constructor(readonly code: "expired" | "closed" | "invalid" | "shift_full" | "not_allowed") {
    super(code);
    this.name = "LinkFlowError";
  }
}

const ACTIVE: RegistrationStatus[] = ["incomplete", "awaiting_agreement", "confirmed", "checked_in"];

async function partyIdFor(session: LinkSession): Promise<{ partyId: string; registrationId: string | null }> {
  if (session.subjectType === "party") return { partyId: session.subjectId, registrationId: null };
  const { data } = await db().from("volunteer_registrations").select("party_id").eq("id", session.subjectId).maybeSingle();
  if (!data) throw new LinkFlowError("expired");
  return { partyId: data.party_id, registrationId: session.subjectId };
}

type PartyData = {
  id: string;
  registrant_person_id: string;
  source: string;
  intake_party_size: number | null;
  intake_finished_at: string | null;
  events: {
    id: string;
    slug: string;
    starts_at: string;
    ends_at: string;
    timezone: string;
    cutoff_offset: string;
    venue_name: string | null;
    address: string | null;
    accompany_under_age: number;
    min_age: number | null;
    event_texts: { locale: string; title: string }[];
    event_shifts: { id: string; label: string; starts_at: string; ends_at: string; capacity: number }[];
  };
  volunteer_registrations: {
    id: string;
    status: RegistrationStatus;
    is_minor: boolean;
    person: { id: string; first_name: string; last_name: string; email: string | null; birth_year: number | null } | null;
    registration_shifts: { shift_id: string }[];
  }[];
};

async function loadPartyData(partyId: string): Promise<PartyData> {
  const { data, error } = await db()
    .from("volunteer_parties")
    .select(
      "id, registrant_person_id, source, intake_party_size, intake_finished_at, events (id, slug, starts_at, ends_at, timezone, cutoff_offset, venue_name, address, accompany_under_age, min_age, event_texts (locale, title), event_shifts (id, label, starts_at, ends_at, capacity)), volunteer_registrations (id, status, is_minor, person:people!volunteer_registrations_person_id_fkey (id, first_name, last_name, email, birth_year), registration_shifts (shift_id))",
    )
    .eq("id", partyId)
    .single();
  if (error || !data) throw new LinkFlowError("expired");
  return data as unknown as PartyData;
}

function eventTiming(e: PartyData["events"]) {
  return { startsAt: new Date(e.starts_at), cutoffOffsetHours: intervalToHours(e.cutoff_offset) };
}

export async function getLinkView(session: LinkSession): Promise<LinkView> {
  const { partyId, registrationId } = await partyIdFor(session);
  const party = await loadPartyData(partyId);
  const e = party.events;
  const { data: taken } = await db().rpc("shift_spots_taken", { p_event_ids: [e.id] });
  const takenMap = new Map((taken ?? []).map((r) => [r.shift_id, r.taken]));
  const registrant = party.volunteer_registrations.find((r) => r.person?.id === party.registrant_person_id);
  const rsvp = session.purpose === "finish" && session.subjectType === "party" && party.source === "eventbrite_intake";
  const intake: LinkIntake | null = rsvp
    ? {
        partySize: party.intake_party_size ?? 1,
        finished: party.intake_finished_at !== null,
        people: party.volunteer_registrations
          .filter((r) => ACTIVE.includes(r.status) && r.person)
          .map((r) => ({ registrationId: r.id, firstName: r.person!.first_name, lastName: r.person!.last_name, email: r.person!.email ?? "", isRegistrant: r.person!.id === party.registrant_person_id }))
          .sort((a, b) => Number(b.isRegistrant) - Number(a.isRegistrant)),
      }
    : null;
  return {
    purpose: session.purpose as LinkView["purpose"],
    event: {
      slug: e.slug,
      title: e.event_texts.find((t) => t.locale === "en")?.title ?? e.slug,
      startsAt: e.starts_at,
      endsAt: e.ends_at,
      venueName: e.venue_name,
      address: e.address,
      cutoffAt: cutoffAt(eventTiming(e)).toISOString(),
      closed: isPastCutoff(eventTiming(e), new Date()),
    },
    shifts: [...e.event_shifts]
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
      .map((s) => ({ id: s.id, label: s.label, startsAt: s.starts_at, endsAt: s.ends_at, capacity: s.capacity, taken: takenMap.get(s.id) ?? 0 })),
    canSign: isDocuSignConfigured() && party.volunteer_registrations.some((r) => r.status === "awaiting_agreement" && (session.purpose === "manage" || session.purpose === "sign" || r.id === registrationId)),
    // A complete or guardian link sees only its own person; manage and sign see the whole party.
    people: party.volunteer_registrations
      .filter((r) => session.purpose === "manage" || session.purpose === "sign" || r.id === registrationId)
      .map((r) => ({
        registrationId: r.id,
        firstName: r.person?.first_name ?? "",
        lastName: r.person?.last_name ?? "",
        status: r.status,
        isMinor: r.is_minor,
        isRegistrant: r.person?.id === party.registrant_person_id,
        shiftIds: r.registration_shifts.map((s) => s.shift_id),
      })),
    subjectRegistrationId: registrationId,
    registrantName: registrant?.person ? `${registrant.person.first_name} ${registrant.person.last_name}` : "",
    intake,
    // Only links that cover the whole party carry its code.
    checkInQrSvg: session.purpose === "manage" || session.purpose === "sign" ? await partyCheckInSvg(partyId) : null,
  };
}

async function setStatus(registrationId: string, from: RegistrationStatus, to: RegistrationStatus, reason: string) {
  if (!canTransition(from, to)) throw new LinkFlowError("not_allowed");
  const { data, error } = await db().rpc("set_registration_status", { p_registration: registrationId, p_from: from, p_to: to, p_actor_kind: "self", p_actor_staff: null as unknown as string, p_reason: reason });
  if (error) throw new Error(`status: ${error.message}`);
  if (!data) throw new LinkFlowError("not_allowed");
}

function requireOpen(party: PartyData) {
  if (isPastCutoff(eventTiming(party.events), new Date())) throw new LinkFlowError("closed");
}

/** An adult added to a party confirms their details (status incomplete → awaiting_agreement). */
export async function completeDetails(session: LinkSession, input: { firstName: string; lastName: string; phone: string; adult: boolean; photoConsent: boolean }) {
  if (session.purpose !== "complete" && session.purpose !== "finish") throw new LinkFlowError("not_allowed");
  const { partyId } = await partyIdFor(session);
  const party = await loadPartyData(partyId);
  requireOpen(party);
  const reg = party.volunteer_registrations.find((r) => r.id === session.subjectId);
  if (!reg?.person) throw new LinkFlowError("expired");
  if (!input.adult) throw new LinkFlowError("invalid");
  await db().from("people").update({ first_name: input.firstName, last_name: input.lastName, phone: input.phone || null, last_activity_at: new Date().toISOString() }).eq("id", reg.person.id);
  await db().from("volunteer_registrations").update({ photo_consent: input.photoConsent }).eq("id", reg.id);
  if (reg.status === "incomplete") await setStatus(reg.id, "incomplete", "awaiting_agreement", "details confirmed from emailed link");
}

/** A guardian outside the party gives their name and agrees for the minor (incomplete → awaiting_agreement). */
export async function guardianConfirm(session: LinkSession, input: { firstName: string; lastName: string; phone: string; photoConsent: boolean }) {
  if (session.purpose !== "guardian") throw new LinkFlowError("not_allowed");
  const { partyId } = await partyIdFor(session);
  const party = await loadPartyData(partyId);
  requireOpen(party);
  const { data: reg } = await db().from("volunteer_registrations").select("id, status, guardian_person_id").eq("id", session.subjectId).single();
  if (!reg?.guardian_person_id) throw new LinkFlowError("expired");
  await db().from("people").update({ first_name: input.firstName, last_name: input.lastName, phone: input.phone || null, last_activity_at: new Date().toISOString() }).eq("id", reg.guardian_person_id);
  await db().from("volunteer_registrations").update({ photo_consent: input.photoConsent }).eq("id", reg.id);
  if (reg.status === "incomplete") await setStatus(reg.id, "incomplete", "awaiting_agreement", "guardian confirmed from emailed link");
}

/**
 * Cancel people from a party (the registrant's manage link, or a member
 * cancelling themselves). Minors left without an accompanying adult are
 * cancelled too (02 §5.3 cascade); their names come back so the page says why.
 */
export async function cancelPeople(session: LinkSession, registrationIds: string[]): Promise<{ cascaded: string[] }> {
  const { partyId, registrationId } = await partyIdFor(session);
  const ownsParty = session.purpose === "manage" || session.purpose === "sign";
  if (!ownsParty && !(registrationIds.length === 1 && registrationIds[0] === registrationId)) throw new LinkFlowError("not_allowed");
  const party = await loadPartyData(partyId);
  const active = party.volunteer_registrations.filter((r) => ACTIVE.includes(r.status));
  const targets = active.filter((r) => registrationIds.includes(r.id));
  if (!targets.length) throw new LinkFlowError("invalid");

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
  const cascade = cascadeRemovals(members, targets.map((t) => t.id), event);

  for (const r of targets) await setStatus(r.id, r.status, "cancelled", ownsParty ? "cancelled by the registrant" : "cancelled by the volunteer");
  for (const id of cascade) {
    const r = active.find((x) => x.id === id)!;
    await setStatus(r.id, r.status, "cancelled", "cancelled with the adult accompanying them");
  }
  return { cascaded: cascade.map((id) => members.find((m) => m.key === id)!.firstName) };
}

/** Move one person to other shifts (manage link). Capacity is re-checked in the database. */
export async function changeShifts(session: LinkSession, registrationId: string, shiftIds: string[]) {
  if (session.purpose !== "manage" && session.purpose !== "sign") throw new LinkFlowError("not_allowed");
  const party = await loadPartyData(session.subjectId);
  requireOpen(party);
  if (!party.volunteer_registrations.some((r) => r.id === registrationId)) throw new LinkFlowError("not_allowed");
  const { error } = await db().rpc("change_registration_shifts", { p_registration: registrationId, p_shift_ids: shiftIds });
  if (error) throw error.message.startsWith("shift_full") ? new LinkFlowError("shift_full") : new LinkFlowError("invalid");
}
