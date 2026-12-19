import { partyCheckInQr } from "./party-checkin";
import "server-only";
import { db } from "@/lib/db/client";
import { intervalToHours } from "@/lib/db/public-events";
import { sendEmail } from "@/lib/email/send";
import { CompleteSignupEmail, GuardianSignupEmail, SignupConfirmationEmail, type EventLine } from "@/lib/email/templates/volunteer";
import { formatEventDate, formatTime, formatTimeRange } from "@/i18n/format";
import { issueLink } from "@/lib/links/tokens";
import { isDocuSignConfigured } from "./docusign-config";
import { cutoffAt, linkExpiresAt } from "./cutoff";

/*
 * After a sign-up (slice 6.2): the registrant's confirmation with their
 * manage link (and sign link once DocuSign is connected), an email to each
 * adult they added, and one to each outside guardian. Links are emailed,
 * never shown on screen, and each has one purpose and an expiry.
 */

type PartyRow = {
  id: string;
  registrant_person_id: string;
  events: { id: string; starts_at: string; ends_at: string; cutoff_offset: string; venue_name: string | null; address: string | null; event_texts: { locale: string; title: string }[] };
  volunteer_registrations: {
    id: string;
    status: string;
    is_minor: boolean;
    person: { id: string; first_name: string; last_name: string; email: string | null } | null;
    guardian: { id: string; email: string | null } | null;
    registration_shifts: { event_shifts: { label: string; starts_at: string } | null }[];
  }[];
};

export async function loadParty(partyId: string): Promise<PartyRow> {
  const { data, error } = await db()
    .from("volunteer_parties")
    .select(
      "id, registrant_person_id, events (id, starts_at, ends_at, cutoff_offset, venue_name, address, event_texts (locale, title)), volunteer_registrations (id, status, is_minor, person:people!volunteer_registrations_person_id_fkey (id, first_name, last_name, email), guardian:people!volunteer_registrations_guardian_person_id_fkey (id, email), registration_shifts (event_shifts (label, starts_at)))",
    )
    .eq("id", partyId)
    .single();
  if (error || !data) throw new Error(`party load: ${error?.message}`);
  return data as unknown as PartyRow;
}

export function eventLine(event: PartyRow["events"]): EventLine {
  const starts = new Date(event.starts_at);
  return {
    title: event.event_texts.find((t) => t.locale === "en")?.title ?? "",
    when: `${formatEventDate(starts, "en-US")} · ${formatTimeRange(starts, new Date(event.ends_at), "en-US")}`,
    where: [event.venue_name, event.address].filter(Boolean).join(", ") || null,
  };
}

export function cutoffText(event: PartyRow["events"]): string {
  const at = cutoffAt({ startsAt: new Date(event.starts_at), cutoffOffsetHours: intervalToHours(event.cutoff_offset) });
  return `${formatEventDate(at, "en-US")} at ${formatTime(at, "en-US")} CT`;
}

const shiftLabels = (r: PartyRow["volunteer_registrations"][number]) =>
  r.registration_shifts
    .map((s) => s.event_shifts)
    .filter((s): s is { label: string; starts_at: string } => s !== null)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    .map((s) => s.label);

export async function sendSignupEmails(partyId: string): Promise<void> {
  const party = await loadParty(partyId);
  const event = party.events;
  const timing = { startsAt: new Date(event.starts_at), endsAt: new Date(event.ends_at), cutoffOffsetHours: intervalToHours(event.cutoff_offset) };
  const issuedAt = new Date();
  const line = eventLine(event);
  const cutoff = cutoffText(event);
  const registrant = party.volunteer_registrations.find((r) => r.person?.id === party.registrant_person_id);
  if (!registrant?.person?.email) return;
  const registrantName = `${registrant.person.first_name} ${registrant.person.last_name}`;

  const people = party.volunteer_registrations.map((r) => {
    const signsNow = r.person?.id === party.registrant_person_id || (r.is_minor && r.guardian?.id === party.registrant_person_id);
    return {
      name: `${r.person?.first_name ?? ""} ${r.person?.last_name ?? ""}`.trim(),
      shifts: shiftLabels(r),
      status: (r.status === "confirmed" ? "confirmed" : signsNow ? "signs_now" : "emailed") as "confirmed" | "signs_now" | "emailed",
    };
  });

  const manageUrl = await issueLink({ purpose: "manage", subjectType: "party", subjectId: party.id, expiresAt: linkExpiresAt("manage", { issuedAt, event: timing }) });
  const signUrl =
    isDocuSignConfigured() && people.some((p) => p.status === "signs_now")
      ? await issueLink({ purpose: "sign", subjectType: "party", subjectId: party.id, expiresAt: linkExpiresAt("sign", { issuedAt, event: timing }) })
      : null;

  const qr = await partyCheckInQr(party.id);
  await sendEmail({
    to: registrant.person.email,
    subject: `You're signed up: ${line.title}`,
    tag: "volunteer-signup",
    body: SignupConfirmationEmail({ firstName: registrant.person.first_name, event: line, people, signUrl, manageUrl, cutoff, checkInImage: "checkin-qr" }),
    inline: [{ contentId: "checkin-qr", filename: "check-in-code.png", content: qr.png, contentType: "image/png" }],
  });

  for (const r of party.volunteer_registrations) {
    if (r.person?.id === party.registrant_person_id || r.status === "confirmed") continue;
    if (!r.is_minor && r.person?.email && r.status === "incomplete") {
      const url = await issueLink({ purpose: "complete", subjectType: "registration", subjectId: r.id, expiresAt: linkExpiresAt("complete", { issuedAt, event: timing }) });
      await sendEmail({
        to: r.person.email,
        subject: `Finish your sign-up: ${line.title}`,
        tag: "volunteer-complete",
        body: CompleteSignupEmail({ firstName: r.person.first_name, addedBy: registrantName, event: line, shifts: shiftLabels(r), url, cutoff }),
      });
    } else if (r.is_minor && r.guardian && r.guardian.id !== party.registrant_person_id && r.guardian.email) {
      const url = await issueLink({ purpose: "guardian", subjectType: "registration", subjectId: r.id, expiresAt: linkExpiresAt("guardian", { issuedAt, event: timing }) });
      await sendEmail({
        to: r.guardian.email,
        subject: `Your OK is needed: ${line.title}`,
        tag: "volunteer-guardian",
        body: GuardianSignupEmail({ minorName: `${r.person?.first_name ?? ""} ${r.person?.last_name ?? ""}`.trim(), addedBy: registrantName, event: line, shifts: shiftLabels(r), url, cutoff }),
      });
    }
  }
}
