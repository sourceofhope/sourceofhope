import { covers, requiredAgreements, type Agreement, type AgreementType } from "./agreements";
import { REGISTRATION_STATUSES, type RegistrationStatus } from "./registration";

/*
 * The portal roster's rules (slice 6.6), pure so they can be tested without
 * a database: the agreement indicator beside each name, and the filters.
 */

/** on_file: every agreement the event needs is signed and valid. pending: an envelope is out. */
export type AgreementIndicator = "on_file" | "pending" | "declined" | "none";

export function agreementIndicator(agreements: readonly Agreement[], event: { startsAt: Date; requiredAgreements: readonly AgreementType[] }, always?: readonly AgreementType[]): AgreementIndicator {
  const needed = requiredAgreements(event, always);
  if (needed.every((type) => agreements.some((a) => a.type === type && covers(a, event.startsAt)))) return "on_file";
  if (agreements.some((a) => a.status === "sent" || a.status === "delivered")) return "pending";
  if (agreements.some((a) => a.status === "declined")) return "declined";
  return "none";
}

/** The status filter: one status, or "waiting" for everyone who still owes something before the cutoff. */
export const STATUS_FILTERS = ["waiting", ...REGISTRATION_STATUSES] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number];

export const WAITING: readonly RegistrationStatus[] = ["incomplete", "awaiting_agreement"];

export function statusesFor(filter: StatusFilter | null): readonly RegistrationStatus[] | null {
  if (!filter) return null;
  return filter === "waiting" ? WAITING : [filter];
}

export function parseStatusFilter(value: string | null | undefined): StatusFilter | null {
  return value && (STATUS_FILTERS as readonly string[]).includes(value) ? (value as StatusFilter) : null;
}

/** What staff may do to a registration in this status (the UI hides the rest; the server checks again). */
export function rosterActions(status: RegistrationStatus, beforeCutoff: boolean): { resend: boolean; cancel: boolean; restore: boolean } {
  return {
    resend: beforeCutoff && WAITING.includes(status),
    cancel: status === "incomplete" || status === "awaiting_agreement" || status === "confirmed",
    restore: status === "removed_at_cutoff",
  };
}

/** Who belongs on a printed roster: everyone still coming, whether or not they've finished. */
export const PRINTED: readonly RegistrationStatus[] = ["incomplete", "awaiting_agreement", "confirmed", "checked_in"];

/** Case and accent-insensitive name search for check-in ("jose" finds "José"). */
export function matchesSearch(name: string, query: string): boolean {
  const fold = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  const q = fold(query);
  if (!q) return true;
  const target = fold(name);
  return q.split(/\s+/).every((part) => target.includes(part));
}
