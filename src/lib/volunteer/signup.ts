import "server-only";
import { db } from "@/lib/db/client";
import { intervalToHours } from "@/lib/db/public-events";
import { createLogger } from "@/lib/platform/log";
import { missingAgreements, type Agreement, type AgreementType } from "./agreements";
import { cutoffAt } from "./cutoff";
import { isDocuSignConfigured } from "./docusign-config";
import { isMinor, validateParty, type PartyEvent, type PartyMember } from "./party";
import { initialStatus } from "./registration";
import type { SignupIssue, SignupMember, SignupRequest, SignupResult } from "./signup-schema";

/*
 * Volunteer sign-up (slice 6.1). Every party rule is checked here on the
 * server with readable issues; capacity, the cutoff and duplicates are
 * settled inside one database transaction (create_volunteer_party), so a
 * shift is never oversold however many people sign up at once.
 */

const log = createLogger("volunteer.signup");

export type SignupEvent = PartyEvent & {
  id: string;
  slug: string;
  title: string;
  requiredAgreements: AgreementType[];
  cutoffHours: number;
  shiftIds: string[];
};

export async function loadSignupEvent(slug: string): Promise<SignupEvent | null> {
  const { data, error } = await db()
    .from("events")
    .select("id, slug, status, ownership, starts_at, timezone, min_age, accompany_under_age, required_agreements, cutoff_offset, event_texts (locale, title), event_shifts (id)")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error(`signup event: ${error.message}`);
  if (!data || data.status !== "published" || data.ownership !== "tsoh") return null;
  return {
    id: data.id,
    slug: data.slug,
    title: data.event_texts.find((t) => t.locale === "en")?.title ?? data.slug,
    startsAt: new Date(data.starts_at),
    timezone: data.timezone,
    minAge: data.min_age,
    accompanyUnderAge: data.accompany_under_age,
    requiredAgreements: data.required_agreements as AgreementType[],
    cutoffHours: intervalToHours(data.cutoff_offset),
    shiftIds: data.event_shifts.map((s) => s.id),
  };
}

export function toPartyMembers(members: readonly SignupMember[]): PartyMember[] {
  return members.map((m) => ({
    key: m.key,
    firstName: m.firstName,
    lastName: m.lastName,
    email: m.email || null,
    birthYear: m.age === "minor" ? m.birthYear : null,
    shiftIds: m.shiftIds,
    isRegistrant: m.isRegistrant,
    signedForByRegistrant: m.signedForByRegistrant,
    guardianEmail: m.guardianEmail || null,
  }));
}

/** Existing people's completed agreements, by exact name and email (02 §5.3). */
async function agreementsFor(members: readonly SignupMember[]): Promise<Map<string, Agreement[]>> {
  const out = new Map<string, Agreement[]>();
  const emails = [...new Set(members.map((m) => m.email || m.guardianEmail).filter(Boolean))];
  if (!emails.length) return out;
  const { data: people } = await db().from("people").select("id, first_name, last_name, email").in("email", emails);
  const ids = (people ?? []).map((p) => p.id);
  const { data: agreements } = ids.length
    ? await db().from("agreements").select("subject_person_id, type, status, completed_at, valid_until").in("subject_person_id", ids).eq("status", "completed")
    : { data: [] };
  for (const m of members) {
    const person = (people ?? []).find(
      (p) => p.first_name.toLowerCase() === m.firstName.toLowerCase() && p.last_name.toLowerCase() === m.lastName.toLowerCase() && p.email?.toLowerCase() === (m.email || m.guardianEmail).toLowerCase(),
    );
    if (!person) continue;
    out.set(
      m.key,
      (agreements ?? [])
        .filter((a) => a.subject_person_id === person.id)
        .map((a) => ({ type: a.type as AgreementType, status: "completed", completedAt: a.completed_at ? new Date(a.completed_at) : null, validUntil: a.valid_until ? new Date(a.valid_until) : null })),
    );
  }
  return out;
}

/** The public result plus the party id, which only the server uses (for emails). */
export type SignupOutcome = (Extract<SignupResult, { ok: true }> & { partyId: string }) | Extract<SignupResult, { ok: false }>;

export async function signUp(request: SignupRequest): Promise<SignupOutcome> {
  const event = await loadSignupEvent(request.event);
  if (!event) return { ok: false, error: "unavailable" };
  if (new Date() >= cutoffAt({ startsAt: event.startsAt, cutoffOffsetHours: event.cutoffHours })) return { ok: false, error: "past_cutoff" };

  const unknownShift = request.members.flatMap((m) => m.shiftIds).find((id) => !event.shiftIds.includes(id));
  if (unknownShift) return { ok: false, error: "invalid", issues: [{ code: "unknown_shift", shiftId: unknownShift }] };

  const members = toPartyMembers(request.members);
  const issues: SignupIssue[] = validateParty(members, event).map((issue) => (issue.code === "duplicate_person" ? { code: issue.code, key: issue.keys[1] } : issue));
  if (issues.length) return { ok: false, error: "invalid", issues };

  const registrantIsAdult = !isMinor(members.find((m) => m.isRegistrant)!, event);
  const onFile = await agreementsFor(request.members);
  const covered = (key: string) => missingAgreements(onFile.get(key) ?? [], event).length === 0;

  const plan = request.members.map((m) => {
    const party = members.find((p) => p.key === m.key)!;
    const minor = isMinor(party, event);
    // Who confirms and signs now: the registrant, and minors an adult registrant is guardian of.
    const signedNow = m.isRegistrant ? registrantIsAdult : minor && m.signedForByRegistrant && registrantIsAdult;
    return { m, minor, signedNow, status: initialStatus({ confirmedByPerson: signedNow, hasValidAgreements: covered(m.key) }) };
  });

  const { data, error } = await db().rpc("create_volunteer_party", {
    p: {
      event_id: event.id,
      locale: request.locale,
      ...request.attribution,
      members: plan.map(({ m, minor, status }) => ({
        key: m.key,
        first_name: m.firstName,
        last_name: m.lastName,
        email: m.email,
        phone: m.phone,
        birth_year: minor && m.birthYear !== null ? String(m.birthYear) : "",
        is_registrant: m.isRegistrant,
        is_minor: minor,
        signed_for_by_registrant: m.signedForByRegistrant && registrantIsAdult,
        guardian_email: m.guardianEmail,
        photo_consent: m.photoConsent,
        status,
        shift_ids: m.shiftIds,
      })),
    },
  });
  if (error) {
    const [code, detail] = error.message.split(":");
    if (code === "shift_full") return { ok: false, error: "invalid", issues: [{ code: "shift_full", shiftId: detail }] };
    if (code === "already_registered") return { ok: false, error: "invalid", issues: [{ code: "already_registered", key: detail }] };
    if (code === "past_cutoff") return { ok: false, error: "past_cutoff" };
    if (code === "event_unavailable") return { ok: false, error: "unavailable" };
    log.error("signup failed", { error: error.message });
    return { ok: false, error: "failed" };
  }

  const fullName = (m: SignupMember) => `${m.firstName} ${m.lastName}`;
  return {
    ok: true,
    partyId: (data as { party_id: string }).party_id,
    signsFor: plan.filter((p) => p.signedNow && p.status !== "confirmed").map((p) => fullName(p.m)),
    emailed: plan.filter((p) => !p.signedNow).map((p) => fullName(p.m)),
    confirmed: plan.filter((p) => p.status === "confirmed").map((p) => fullName(p.m)),
    cutoffAt: cutoffAt({ startsAt: event.startsAt, cutoffOffsetHours: event.cutoffHours }).toISOString(),
    canSignNow: isDocuSignConfigured() && plan.some((p) => p.signedNow && p.status !== "confirmed"),
  };
}
