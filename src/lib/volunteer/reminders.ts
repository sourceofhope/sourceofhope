/*
 * Agreement reminders (02 §5.4): the email at sign-up, then weekly while
 * the person still has to act, then a final one 24 hours before the cutoff.
 * One mechanism, ours. They stop on completion, cancellation or removal,
 * because only incomplete and awaiting_agreement registrations get them.
 */

export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
export const FINAL_BEFORE_CUTOFF_MS = 24 * 60 * 60 * 1000;

export type ReminderKind = "weekly" | "final";

export type ReminderState = {
  status: string;
  /** When they signed up: the sign-up email is the first reminder. */
  createdAt: Date;
  /** The last reminder of any kind we sent, if one was. */
  lastSentAt: Date | null;
  finalSent: boolean;
  cutoffAt: Date;
};

/** Which reminder is due now, if any. Run hourly; sending one records it, so a run never repeats. */
export function reminderDue(state: ReminderState, now: Date): ReminderKind | null {
  if (state.status !== "incomplete" && state.status !== "awaiting_agreement") return null;
  if (now >= state.cutoffAt) return null;
  const finalWindow = new Date(state.cutoffAt.getTime() - FINAL_BEFORE_CUTOFF_MS);
  if (now >= finalWindow) return state.finalSent ? null : "final";
  const since = (state.lastSentAt ?? state.createdAt).getTime();
  return now.getTime() - since >= WEEK_MS ? "weekly" : null;
}
