import "server-only";
import { getTranslations } from "next-intl/server";
import { formatDate } from "@/i18n/format";
import { getRoster } from "@/lib/volunteer/roster";
import { shiftLabels } from "@/lib/volunteer/roster-files";
import { tableCsv } from "@/lib/volunteer/summary-csv";
import { eventReport, hours } from "./reports";

/*
 * Group actions on the Events list (design review 2026-12-12): one file
 * for several events. Built for this download only; nothing is stored.
 */

const stamp = (now: Date) => now.toISOString().slice(0, 10);

/**
 * Every person signed up for the chosen events, one row each, event by
 * event. Email and phone only with the contact toggle. The Group ID stays
 * the same for everyone who signed up together, so a sheet built from this
 * file (allocations per group, say) can be matched back to its group.
 */
export async function attendeesCsv(eventIds: string[], withContact: boolean, now: Date): Promise<{ fileName: string; body: string }> {
  const t = await getTranslations({ locale: "en-US", namespace: "Staff.volunteers" });
  const te = await getTranslations({ locale: "en-US", namespace: "Staff.events" });
  const rosters = (await Promise.all(eventIds.map((id) => getRoster(id, { status: null, withContact })))).filter((r) => r !== null);
  rosters.sort((a, b) => a.event.startsAt.localeCompare(b.event.startsAt));
  // One column per sign-up question, by its wording, across the chosen events; answers sit on the row of whoever signed the group up.
  const questionLabels = [...new Set(rosters.flatMap((r) => r.event.questions.map((q) => q.label)))];
  const headings = [te("columns.event"), te("columns.when"), t("csv.groupId"), t("columns.name"), t("columns.party"), t("columns.shifts"), t("columns.status"), t("columns.agreement"), ...(withContact ? [t("csv.email"), t("csv.phone")] : []), ...questionLabels];
  const rows = rosters.flatMap((roster) =>
    roster.rows.map((row) => [
      roster.event.title,
      formatDate(new Date(roster.event.startsAt), "en-US", "medium"),
      row.partyId,
      row.name,
      row.isRegistrant ? t("registrant") : t("partyOf", { name: row.registrantName }),
      shiftLabels(row, roster, t("noShift")),
      t(`status.${row.status}`),
      t(`agreement.${row.agreement}`),
      ...(withContact ? [row.contact?.email ?? "", row.contact?.phone ?? ""] : []),
      ...questionLabels.map((label) => {
        const question = roster.event.questions.find((q) => q.label === label);
        return (question && row.answers?.[question.id]) || "";
      }),
    ]),
  );
  return { fileName: `${te("group.attendeesFile")}-${stamp(now)}.csv`, body: tableCsv(headings, rows) };
}

/** Outcomes and volunteer hours for the chosen events, with a total row. */
export async function eventsReportCsv(eventIds: string[], now: Date): Promise<{ fileName: string; body: string }> {
  const t = await getTranslations({ locale: "en-US", namespace: "Staff.reports" });
  const te = await getTranslations({ locale: "en-US", namespace: "Staff.events" });
  const chosen = new Set(eventIds);
  const rows = (await eventReport("all", now)).filter((r) => chosen.has(r.eventId));
  const c = (key: "event" | "date" | "signedUp" | "checkedIn" | "noShow" | "cancelled" | "removed" | "hours") => t(`events.columns.${key}`);
  const sum = (pick: (r: (typeof rows)[number]) => number) => rows.reduce((total, r) => total + pick(r), 0);
  return {
    fileName: `${te("group.reportFile")}-${stamp(now)}.csv`,
    body: tableCsv(
      [c("event"), c("date"), c("signedUp"), c("checkedIn"), c("noShow"), c("cancelled"), c("removed"), c("hours")],
      [
        ...rows.map((r) => [r.title, formatDate(new Date(r.startsAt), "en-US", "medium"), r.signedUp, r.checkedIn, r.noShow, r.cancelled, r.removedAtCutoff, hours(r.volunteerMinutes)]),
        [t("events.total"), "", sum((r) => r.signedUp), sum((r) => r.checkedIn), sum((r) => r.noShow), sum((r) => r.cancelled), sum((r) => r.removedAtCutoff), hours(sum((r) => r.volunteerMinutes))],
      ],
    ),
  };
}
