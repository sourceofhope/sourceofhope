import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PortalPage } from "@/components/layout/portal-shell";
import { Alert } from "@/components/ui/alert";
import { Heading } from "@/components/ui/heading";
import { Stat, StatList } from "@/components/ui/stat";
import { CloseoutButton, EventPicker, SummaryButton } from "@/features/portal/event-day-controls";
import { eventOptions, ExportsList, pickEvent } from "@/features/portal/event-day-view";
import { formatEventDate, formatNumber, formatTime } from "@/i18n/format";
import { requirePermissionPage } from "@/lib/auth/guard";
import { hasPermission } from "@/lib/permissions";
import { eventDayState } from "@/lib/volunteer/event-day";
import { listExports } from "@/lib/volunteer/exports";
import { rosterEvents } from "@/lib/volunteer/roster";

export const metadata: Metadata = { title: "Close out" };

/*
 * /staff/volunteers/closeout (slice 6.7, spec §15): once the event has
 * started, mark everyone who didn't check in as a no-show (volunteers.manage),
 * then keep a summary: totals here and, with rosters.export, a CSV.
 */
export default async function CloseoutPage({ searchParams }: { searchParams: Promise<{ event?: string }> }) {
  const { staff } = await requirePermissionPage("volunteers.manage", "/staff/volunteers/closeout");
  const t = await getTranslations("Staff.volunteers.day");
  const tv = await getTranslations("Staff.volunteers");
  const params = await searchParams;
  const now = new Date();
  const events = await rosterEvents(now);
  const eventId = pickEvent(events, params.event, now);
  const event = events.find((e) => e.id === eventId) ?? null;
  const state = eventId ? await eventDayState(eventId) : null;
  const canExport = hasPermission(staff, "rosters.export");
  const files = eventId && canExport ? (await listExports(eventId, now)).filter((f) => f.kind === "summary_csv") : [];

  if (!event || !state) {
    return (
      <PortalPage title={t("closeout.title")} lead={t("closeout.lead")}>
        <p className="m-0 text-ink-soft">{tv("noEvents")}</p>
      </PortalPage>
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
    <PortalPage title={t("closeout.title")} lead={t("closeout.lead")}>
      <EventPicker events={await eventOptions(events, now)} eventId={event.id} path="/staff/volunteers/closeout" />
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
    </PortalPage>
  );
}
