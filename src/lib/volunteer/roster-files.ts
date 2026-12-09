import "server-only";
import { getTranslations } from "next-intl/server";
import { formatEventDate, formatTime } from "@/i18n/format";
import { rosterPdf } from "@/lib/pdf/roster-pdf";
import { checkInTimes, eventDayState } from "./event-day";
import { exportFileName, pdfFonts, type ExportField } from "./exports";
import { getRoster, type Roster, type RosterRow } from "./roster";
import { PRINTED } from "./roster-rules";
import { summaryCsv } from "./summary-csv";

/*
 * The files staff take away on event day (slice 6.7): the printed roster as
 * a PDF, and the closeout summary as CSV. The fields follow the caller's
 * toggles (02 §7): contact columns only with volunteers.contact. Portal
 * words are English (spec §15).
 */

const LOCALE = "en-US";

type T = Awaited<ReturnType<typeof getTranslations<"Staff.volunteers">>>;

/** The small line under a name: minor, whose group, anything unfinished. */
export function rowNote(row: RosterRow, t: T): string | null {
  const parts = [row.isMinor ? t("minor") : null, row.isRegistrant ? null : t("partyOf", { name: row.registrantName }), row.status === "confirmed" || row.status === "checked_in" ? null : t(`status.${row.status}`)];
  return parts.filter(Boolean).join(" · ") || null;
}

export const shiftLabels = (row: RosterRow, roster: Roster, none: string) =>
  row.shiftIds.map((id) => roster.event.shifts.find((s) => s.id === id)?.label).filter(Boolean).join(", ") || none;

const contactLines = (row: RosterRow, t: T) => [row.isMinor && (row.contact?.email || row.contact?.phone) ? `${t("guardianContact")}: ${row.contact?.email ?? ""}` : row.contact?.email, row.contact?.phone].filter(Boolean).join("\n");

const fieldsFor = (withContact: boolean): ExportField[] => (withContact ? ["contact"] : []);

/** The roster PDF for one event (optionally one shift): everyone still coming. */
export async function buildRosterPdf(eventId: string, options: { shiftId?: string | null; withContact: boolean; now?: Date }) {
  const roster = await getRoster(eventId, { shiftId: options.shiftId ?? null, status: null, withContact: options.withContact });
  if (!roster) return null;
  const t = await getTranslations({ locale: LOCALE, namespace: "Staff.volunteers" });
  const now = options.now ?? new Date();
  const rows = roster.rows.filter((r) => PRINTED.includes(r.status));
  const starts = new Date(roster.event.startsAt);
  const body = await rosterPdf(
    {
      title: roster.event.title,
      subtitle: t("day.print.when", { date: formatEventDate(starts, LOCALE, now), time: formatTime(starts, LOCALE) }),
      meta: t("day.print.meta", { date: formatEventDate(now, LOCALE, now), count: rows.length }),
      columns: { checkIn: t("day.print.checkIn"), name: t("columns.name"), shifts: t("columns.shifts"), agreement: t("columns.agreement"), contact: t("columns.contact") },
      page: (n, total) => t("day.print.page", { n, total }),
      rows: rows.map((r) => ({
        name: r.name,
        note: rowNote(r, t),
        shifts: shiftLabels(r, roster, t("noShift")),
        agreement: t(`agreement.${r.agreement}`),
        ...(options.withContact ? { contact: contactLines(r, t) } : {}),
      })),
      withContact: options.withContact,
    },
    await pdfFonts(),
  );
  return { body, fields: fieldsFor(options.withContact), fileName: exportFileName(roster.event.title, roster.event.startsAt.slice(0, 10), "roster_pdf") };
}

/** The closeout summary: totals, then everyone who signed up and how it ended. */
export async function buildSummaryCsv(eventId: string, options: { withContact: boolean }) {
  const [roster, state] = await Promise.all([getRoster(eventId, { status: null, withContact: options.withContact }), eventDayState(eventId)]);
  if (!roster || !state) return null;
  const t = await getTranslations({ locale: LOCALE, namespace: "Staff.volunteers" });
  const times = await checkInTimes(roster.rows.filter((r) => r.status === "checked_in").map((r) => r.id));
  const starts = new Date(roster.event.startsAt);
  const c = state.counts;
  const body = summaryCsv({
    totals: [
      [t("day.csv.event"), roster.event.title],
      [t("day.csv.date"), roster.event.startsAt.slice(0, 10)],
      [t("day.csv.expected"), c.confirmed + c.checked_in + c.no_show],
      [t("day.csv.checkedIn"), c.checked_in],
      [t("day.csv.noShows"), c.no_show],
      [t("day.csv.cancelled"), c.cancelled],
      [t("day.csv.removed"), c.removed_at_cutoff],
    ],
    headings: [t("day.csv.name"), t("day.csv.group"), t("day.csv.status"), t("day.csv.shifts"), t("day.csv.agreement"), t("day.csv.checkedInAt"), ...(options.withContact ? [t("day.csv.email"), t("day.csv.phone")] : [])],
    rows: roster.rows.map((r) => [
      r.name,
      r.registrantName,
      t(`status.${r.status}`),
      shiftLabels(r, roster, ""),
      t(`agreement.${r.agreement}`),
      times.get(r.id) ? `${formatEventDate(new Date(times.get(r.id)!.at), LOCALE, starts)} ${formatTime(new Date(times.get(r.id)!.at), LOCALE)}` : "",
      ...(options.withContact ? [r.contact?.email ?? "", r.contact?.phone ?? ""] : []),
    ]),
  });
  return { body, fields: fieldsFor(options.withContact), fileName: exportFileName(roster.event.title, roster.event.startsAt.slice(0, 10), "summary_csv") };
}
