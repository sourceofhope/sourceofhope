/*
 * Eventbrite intake rules (slice 6.5, 02 §5.6), kept pure so they can be
 * tested without a database or Eventbrite.
 */

export type ShiftLoad = { capacity: number; taken: number };

/** An Eventbrite RSVP that hasn't been finished yet: it holds no shift, but its people are coming. */
export type PendingIntake = { partySize: number | null; activePeople: number };

const ACTIVE = new Set(["incomplete", "awaiting_agreement", "confirmed", "checked_in"]);

/** People an unfinished RSVP is expected to bring. Released RSVPs (no one active) hold nothing. */
export function pendingPeople(parties: readonly PendingIntake[]): number {
  return parties.filter((p) => p.activePeople > 0).reduce((sum, p) => sum + Math.max(p.partySize ?? 1, p.activePeople), 0);
}

export function activeCount(statuses: readonly string[]): number {
  return statuses.filter((s) => ACTIVE.has(s)).length;
}

/**
 * Places Eventbrite may still hand out: the open spots across shifts, less
 * the people unfinished RSVPs will bring. Nothing once sign-up has closed.
 */
export function remainingCapacity(shifts: readonly ShiftLoad[], pending: number, signupClosed: boolean): number {
  if (signupClosed) return 0;
  const open = shifts.reduce((sum, s) => sum + Math.max(0, s.capacity - s.taken), 0);
  return Math.max(0, open - pending);
}

/**
 * Whether someone on the finish form is still the person Eventbrite
 * imported. A changed name, or an email that differs from one on file,
 * means a different person: their RSVP place is released and they're
 * treated like anyone newly added, so no record is ever overwritten.
 */
export function samePerson(stored: { firstName: string; lastName: string; email: string | null }, submitted: { firstName: string; lastName: string; email: string }): boolean {
  const eq = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  if (!eq(stored.firstName, submitted.firstName) || !eq(stored.lastName, submitted.lastName)) return false;
  return !stored.email || !submitted.email || eq(stored.email, submitted.email);
}
