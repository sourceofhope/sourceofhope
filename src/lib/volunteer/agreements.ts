import { earliestEighteenthBirthday } from "./age";

/**
 * Volunteer agreement policy (02 §5.2, §5.4). Pure functions over plain
 * records; the database and DocuSign layers supply the data.
 */

/**
 * An agreement's key in the library (agreement_templates, design review
 * 2026-12-12): "general", "serving_hope_addendum", or any entry staff add.
 */
export type AgreementType = string;

/** Signed by every volunteer for every event, unless the library says otherwise. */
export const DEFAULT_ALWAYS_REQUIRED: readonly AgreementType[] = ["general"];

export const AGREEMENT_STATUSES = ["sent", "delivered", "completed", "declined", "voided"] as const;
export type AgreementStatus = (typeof AGREEMENT_STATUSES)[number];

export const AGREEMENT_VALIDITY_MONTHS = 12;

export type Agreement = {
  type: AgreementType;
  status: AgreementStatus;
  completedAt: Date | null;
  validUntil: Date | null;
};

function addMonths(date: Date, months: number): Date {
  const next = new Date(date);
  next.setUTCMonth(next.getUTCMonth() + months);
  return next;
}

/**
 * When a completed agreement stops covering events: its validity (12 months
 * unless the library says otherwise) after it was signed, or for a minor
 * the moment they could first turn 18, whichever is sooner.
 */
export function validUntil(completedAt: Date, subjectBirthYear?: number | null, validMonths = AGREEMENT_VALIDITY_MONTHS): Date {
  const expires = addMonths(completedAt, validMonths);
  if (subjectBirthYear == null) return expires;
  const adult = earliestEighteenthBirthday(subjectBirthYear);
  return adult < expires ? adult : expires;
}

/** The agreements an event needs: the ones every volunteer signs, plus any it lists. */
export function requiredAgreements(event: { requiredAgreements: readonly AgreementType[] }, always: readonly AgreementType[] = DEFAULT_ALWAYS_REQUIRED): AgreementType[] {
  return Array.from(new Set<AgreementType>([...always, ...event.requiredAgreements]));
}

/** An agreement covers an event if it's completed and still valid when the event starts. */
export function covers(agreement: Agreement, eventStartsAt: Date): boolean {
  return agreement.status === "completed" && agreement.validUntil !== null && eventStartsAt <= agreement.validUntil;
}

/** Which required agreements a person still needs for an event. Empty means they're covered. */
export function missingAgreements(
  agreements: readonly Agreement[],
  event: { startsAt: Date; requiredAgreements: readonly AgreementType[] },
  always: readonly AgreementType[] = DEFAULT_ALWAYS_REQUIRED,
): AgreementType[] {
  return requiredAgreements(event, always).filter((type) => !agreements.some((a) => a.type === type && covers(a, event.startsAt)));
}
