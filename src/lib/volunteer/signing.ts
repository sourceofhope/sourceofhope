import "server-only";
import { db } from "@/lib/db/client";
import { createEnvelope, recipientView, templateFor, type ConnectEvent, type DocuSignConfig, type EnvelopeDocument, agreementStatusFor } from "@/lib/docusign/client";
import { env } from "@/lib/env.server";
import type { LinkSession } from "@/lib/links/session";
import { agreementPolicy, templateIds } from "./agreement-library";
import { missingAgreements, validUntil, type Agreement, type AgreementType } from "./agreements";
import { isDocuSignConfigured } from "./docusign-config";
import { canTransition, type RegistrationStatus } from "./registration";

/*
 * Signing agreements (slice 6.3, 02 §5.2–5.4). One envelope per signer per
 * session: their own agreement, one per minor they sign for, plus addenda.
 * A valid agreement on file skips signing. Status comes only from verified
 * Connect webhooks; the signing URL is fetched fresh each time.
 */

/** The account's credentials and, from the agreement library, which template each agreement uses. */
export async function docuSignConfig(): Promise<DocuSignConfig | null> {
  if (!isDocuSignConfigured()) return null;
  const e = env();
  const { adult, minor } = await templateIds();
  return { integrationKey: e.DOCUSIGN_INTEGRATION_KEY!, userId: e.DOCUSIGN_USER_ID!, accountId: e.DOCUSIGN_ACCOUNT_ID!, privateKey: e.DOCUSIGN_PRIVATE_KEY!, baseUri: e.DOCUSIGN_BASE_URI!, templates: adult, minorTemplates: minor };
}

type Person = { id: string; first_name: string; last_name: string; email: string | null; birth_year: number | null };
type Plan = { signer: Person; subjects: { person: Person; isMinor: boolean; registrationId: string }[]; event: { id: string; startsAt: Date; requiredAgreements: AgreementType[] }; partyId: string };

export class SigningError extends Error {
  constructor(readonly code: "notConfigured" | "nothingToSign" | "expired" | "failed") {
    super(code);
    this.name = "SigningError";
  }
}

const PERSON = "id, first_name, last_name, email, birth_year";

/** Who signs, and for whom, from an emailed-link (or just-signed-up) session. */
async function plan(session: LinkSession): Promise<Plan> {
  const registrationIds = session.subjectType === "party" ? null : [session.subjectId];
  let query = db()
    .from("volunteer_registrations")
    .select(
      `id, status, is_minor, party_id, person:people!volunteer_registrations_person_id_fkey (${PERSON}), guardian:people!volunteer_registrations_guardian_person_id_fkey (${PERSON}), volunteer_parties!inner (registrant_person_id), events (id, starts_at, required_agreements)`,
    );
  query = registrationIds ? query.in("id", registrationIds) : query.eq("party_id", session.subjectId);
  const { data, error } = await query;
  if (error || !data?.length) throw new SigningError("expired");
  const rows = data as unknown as {
    id: string;
    status: RegistrationStatus;
    is_minor: boolean;
    party_id: string;
    person: Person;
    guardian: Person | null;
    volunteer_parties: { registrant_person_id: string };
    events: { id: string; starts_at: string; required_agreements: string[] };
  }[];
  const first = rows[0];
  const event = { id: first.events.id, startsAt: new Date(first.events.starts_at), requiredAgreements: first.events.required_agreements as AgreementType[] };
  const waiting = rows.filter((r) => r.status === "awaiting_agreement");

  if (session.purpose === "guardian") {
    if (!first.guardian) throw new SigningError("expired");
    return { signer: first.guardian, subjects: waiting.map((r) => ({ person: r.person, isMinor: true, registrationId: r.id })), event, partyId: first.party_id };
  }
  if (session.purpose === "complete" || session.purpose === "finish") {
    return { signer: first.person, subjects: waiting.map((r) => ({ person: r.person, isMinor: false, registrationId: r.id })), event, partyId: first.party_id };
  }
  // The registrant: themselves, and the minors they are guardian of.
  const registrantId = first.volunteer_parties.registrant_person_id;
  const registrant = rows.find((r) => r.person.id === registrantId)?.person;
  if (!registrant) throw new SigningError("expired");
  return {
    signer: registrant,
    subjects: waiting.filter((r) => r.person.id === registrantId || (r.is_minor && r.guardian?.id === registrantId)).map((r) => ({ person: r.person, isMinor: r.is_minor, registrationId: r.id })),
    event,
    partyId: first.party_id,
  };
}

async function onFile(personIds: string[]): Promise<Map<string, Agreement[]>> {
  const { data } = await db().from("agreements").select("subject_person_id, type, status, completed_at, valid_until").in("subject_person_id", personIds);
  const out = new Map<string, Agreement[]>();
  for (const a of data ?? []) {
    const list = out.get(a.subject_person_id) ?? [];
    list.push({ type: a.type as AgreementType, status: a.status as Agreement["status"], completedAt: a.completed_at ? new Date(a.completed_at) : null, validUntil: a.valid_until ? new Date(a.valid_until) : null });
    out.set(a.subject_person_id, list);
  }
  return out;
}

/** Start (or resume) signing and return a fresh embedded-signing URL. */
export async function startSigning(session: LinkSession, returnUrl: string): Promise<string> {
  const config = await docuSignConfig();
  if (!config) throw new SigningError("notConfigured");
  const policy = await agreementPolicy();
  const p = await plan(session);
  if (!p.subjects.length || !p.signer.email) throw new SigningError("nothingToSign");
  const signer = { name: `${p.signer.first_name} ${p.signer.last_name}`, email: p.signer.email, clientUserId: `${p.partyId}:${p.signer.id}` };

  // Resume a pending envelope for this signer rather than sending another.
  const { data: pending } = await db()
    .from("agreements")
    .select("envelope_id")
    .eq("signer_person_id", p.signer.id)
    .in("subject_person_id", p.subjects.map((s) => s.person.id))
    .in("status", ["sent", "delivered"])
    .not("envelope_id", "is", null)
    .limit(1)
    .maybeSingle();
  if (pending?.envelope_id) return recipientView(config, pending.envelope_id, signer, returnUrl);

  const agreements = await onFile(p.subjects.map((s) => s.person.id));
  const documents: (EnvelopeDocument & { subjectId: string })[] = p.subjects.flatMap((s) =>
    missingAgreements(agreements.get(s.person.id) ?? [], p.event, policy.always).map((type) => ({ type, subjectName: `${s.person.first_name} ${s.person.last_name}`, subjectIsMinor: s.isMinor, subjectId: s.person.id })),
  );
  if (!documents.length) throw new SigningError("nothingToSign");
  // An agreement with no template yet can't be signed online.
  if (documents.some((d) => !templateFor(config, d))) throw new SigningError("notConfigured");

  const envelopeId = await createEnvelope(config, {
    signer,
    emailSubject: "The Source of Hope volunteer agreement",
    customFields: { party_id: p.partyId, signer_person_id: p.signer.id },
    documents,
  });
  const now = new Date().toISOString();
  const { error } = await db()
    .from("agreements")
    .insert(
      documents.map((d) => ({
        subject_person_id: d.subjectId,
        signer_person_id: p.signer.id,
        type: d.type,
        template_id: templateFor(config, d)!,
        template_version: templateFor(config, d)!,
        locale: "en",
        envelope_id: envelopeId,
        status: "sent",
        sent_at: now,
      })),
    );
  if (error) throw new Error(`agreements: ${error.message}`);
  return recipientView(config, envelopeId, signer, returnUrl);
}

/**
 * A verified Connect event (02 §5.2): update the envelope's agreements, and
 * when one completes, confirm every waiting registration it now covers.
 */
export async function applyConnectEvent(event: ConnectEvent): Promise<void> {
  const status = agreementStatusFor(event);
  const envelopeId = event.data?.envelopeId;
  if (!status || !envelopeId) return;
  const { data: rows, error } = await db().from("agreements").select("id, type, subject_person_id, status, people!agreements_subject_person_id_fkey (birth_year)").eq("envelope_id", envelopeId);
  if (error) throw new Error(`agreements: ${error.message}`);
  if (!rows?.length) return;

  if (status !== "completed") {
    // Never step back from completed (deliveries can arrive out of order).
    await db().from("agreements").update({ status }).eq("envelope_id", envelopeId).neq("status", "completed");
    return;
  }
  const completedAt = new Date(event.data?.envelopeSummary?.completedDateTime ?? event.generatedDateTime ?? Date.now());
  const policy = await agreementPolicy();
  for (const row of rows) {
    const birthYear = (row.people as unknown as { birth_year: number | null } | null)?.birth_year ?? null;
    await db().from("agreements").update({ status: "completed", completed_at: completedAt.toISOString(), valid_until: validUntil(completedAt, birthYear, policy.validMonths(row.type)).toISOString() }).eq("id", row.id);
  }

  // Confirm waiting registrations now fully covered.
  const subjects = [...new Set(rows.map((r) => r.subject_person_id))];
  const agreements = await onFile(subjects);
  const { data: waiting } = await db()
    .from("volunteer_registrations")
    .select("id, status, person_id, events (starts_at, required_agreements)")
    .in("person_id", subjects)
    .eq("status", "awaiting_agreement");
  for (const r of waiting ?? []) {
    const ev = r.events as unknown as { starts_at: string; required_agreements: string[] };
    const covered = missingAgreements(agreements.get(r.person_id) ?? [], { startsAt: new Date(ev.starts_at), requiredAgreements: ev.required_agreements as AgreementType[] }, policy.always).length === 0;
    if (covered && canTransition("awaiting_agreement", "confirmed")) {
      await db().rpc("set_registration_status", { p_registration: r.id, p_from: "awaiting_agreement", p_to: "confirmed", p_actor_kind: "system", p_actor_staff: null as unknown as string, p_reason: "agreement signed" });
    }
  }
}
