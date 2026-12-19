import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Alert } from "@/components/ui/alert";
import { Heading } from "@/components/ui/heading";
import { Stat, StatList } from "@/components/ui/stat";
import { CloseoutButton, SummaryButton } from "@/features/portal/event-day-controls";
import { ExportsList } from "@/features/portal/event-day-view";
import { EventWorkspace, openEventTab } from "@/features/portal/event-workspace";
import { formatEventDate, formatNumber, formatTime } from "@/i18n/format";
import { hasPermission } from "@/lib/permissions";
import { eventDayState } from "@/lib/volunteer/event-day";
import { listExports } from "@/lib/volunteer/exports";

export const metadata: Metadata = { title: "Close out" };

/*
 * /staff/events/:id/closeout (slice 6.7, spec §15): once the event has
 * started, mark everyone who didn't check in as a no-show (volunteers.manage),
 * then keep a summary: totals here and, with rosters.export, a CSV.
 */
export default async function CloseoutPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await openEventTab(id, "closeout");
  const { staff, event } = session;
  const t = await getTranslations("Staff.volunteers.day");
  const tv = await getTranslations("Staff.volunteers");
  const now = new Date();
  const state = await eventDayState(id);
  const canExport = hasPermission(staff, "rosters.export");
  const files = canExport ? (await listExports(id, now)).filter((f) => f.kind === "summary_csv") : [];

  if (!state) {
    return (
      <EventWorkspace session={session} current="closeout">
        <p className="m-0 text-ink-soft">{tv("noRoster")}</p>
      </EventWorkspace>
    );
  }

  const c = state.counts;
  const started = new Date(state.startsAt) <= now;
  const closed = state.closedOutAt !== null;
  const when = (iso: string) => `${formatEventDate(new Date(iso), "en-US", now)} · ${formatTime(new Date(iso), "en-US")}`;
  const n = (value: number) => formatNumber(value, "en-US");
  const totals: [string, number][] = closed
    ? [
        [t("closeout.expected"), c.checked_in + c.no_show],
        [t("closeout.checkedIn"), c.checked_in],
        [t("closeout.noShows"), c.no_show],
        [t("closeout.cancelled"), c.cancelled],
        [t("closeout.removed"), c.removed_at_cutoff],
      ]
    : [
        [t("closeout.expected"), state.expected],
        [t("closeout.checkedIn"), c.checked_in],
        [t("closeout.notYet"), c.confirmed],
        [t("closeout.cancelled"), c.cancelled],
        [t("closeout.removed"), c.removed_at_cutoff],
      ];

  return (
    <EventWorkspace session={session} current="closeout">
      <p className="m-0 text-ink-soft">{t("closeout.lead")}</p>
      <section aria-labelledby="closeout-totals" className="flex flex-col gap-4">
        <Heading level={2} size="xl" id="closeout-totals">
          {t("closeout.totals", { event: event.title })}
        </Heading>
        <StatList className="sm:grid-cols-3 lg:grid-cols-5">
          {totals.map(([label, value]) => (
            <Stat key={label} label={label} value={n(value)} />
          ))}
        </StatList>
      </section>
      {closed ? (
        <Alert tone="success">{t("closeout.closedAt", { date: when(state.closedOutAt!) })}</Alert>
      ) : started ? (
        <CloseoutButton eventId={event.id} eventTitle={event.title} notYet={c.confirmed} />
      ) : (
        <Alert tone="info">{t("closeout.notStarted", { when: when(state.startsAt) })}</Alert>
      )}
      {canExport ? (
        <>
          <SummaryButton eventId={event.id} />
          <ExportsList files={files} canContact={hasPermission(staff, "volunteers.contact")} now={now} />
        </>
      ) : null}
    </EventWorkspace>
  );
}
