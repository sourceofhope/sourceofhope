import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ArrowDownTrayIcon } from "@heroicons/react/24/outline";
import { PortalPage } from "@/components/layout/portal-shell";
import { buttonStyles } from "@/components/ui/button";
import { Heading } from "@/components/ui/heading";
import { Stat, StatList } from "@/components/ui/stat";
import { Table, TableHead, Td, Th } from "@/components/ui/table";
import { shortDate, money } from "@/features/portal/format";
import { QueryFilters } from "@/features/portal/query-filters";
import { formatNumber } from "@/i18n/format";
import { requireAnyPermissionPage } from "@/lib/auth/guard";
import { GIVING_PERIODS, parsePeriod, type GivingPeriod } from "@/lib/giving/ops";
import { designationLabel } from "@/lib/giving/receipt";
import { hasPermission } from "@/lib/permissions";
import type { ReportKey } from "@/lib/reports/report-files";
import { eventReport, eventTotals, givingReport, hours, type GivingReportRow } from "@/lib/reports/reports";

export const metadata: Metadata = { title: "Reports" };

/** A plain link, never prefetched: each download is an audited export. */
async function DownloadLink({ report, period, label }: { report: ReportKey; period: GivingPeriod; label: string }) {
  const t = await getTranslations("Staff.reports");
  return (
    <a href={`/staff/reports/export?report=${report}&period=${period}`} download className={buttonStyles({ variant: "secondary", size: "sm" })}>
      <ArrowDownTrayIcon aria-hidden="true" className="size-4" />
      {t("download")}
      <span className="sr-only"> {t("downloadOf", { report: label })}</span>
    </a>
  );
}

async function GivingTable({ id, title, caption, rows, label, report, period }: { id: string; title: string; caption: string; rows: GivingReportRow[]; label: (key: string) => string; report: "designation" | "campaign"; period: GivingPeriod }) {
  const t = await getTranslations("Staff.reports.giving");
  const n = (value: number) => formatNumber(value, "en-US");
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Heading level={2} size="xl" id={id}>
          {title}
        </Heading>
        {rows.length ? <DownloadLink report={report} period={period} label={title} /> : null}
      </div>
      {rows.length ? (
        <Table caption={caption} hideCaption>
          <TableHead>
            <tr>
              <Th>{t(`columns.${report}`)}</Th>
              <Th>{t("columns.payments")}</Th>
              <Th>{t("columns.received")}</Th>
              <Th>{t("columns.refunded")}</Th>
              <Th>{t("columns.net")}</Th>
            </tr>
          </TableHead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <Td>{label(row.key)}</Td>
                <Td>{n(row.payments)}</Td>
                <Td>{money(row.receivedCents)}</Td>
                <Td>{money(row.refundedCents)}</Td>
                <Td>
                  <span className="font-semibold text-ink tabular-nums">{money(row.receivedCents - row.refundedCents)}</span>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : (
        <p className="m-0 text-ink-soft">{t("empty")}</p>
      )}
    </section>
  );
}

/*
 * /staff/reports (slice 7.4): events and volunteer hours for a period
 * (reports.view), and giving by designation and by campaign (giving.view,
 * the portal's one giving view). Each table downloads as CSV; downloads are
 * audited.
 */
export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const { staff } = await requireAnyPermissionPage(["reports.view", "giving.view"]);
  const t = await getTranslations("Staff.reports");
  const tp = await getTranslations("Staff.reports.periods");
  const period = parsePeriod((await searchParams).period);
  const now = new Date();
  const canEvents = hasPermission(staff, "reports.view");
  const canGiving = hasPermission(staff, "giving.view");
  const [events, giving] = await Promise.all([canEvents ? eventReport(period, now) : [], canGiving ? givingReport(period, now) : null]);
  const totals = eventTotals(events);
  const periodName = tp(period).toLowerCase();
  const n = (value: number) => formatNumber(value, "en-US");

  return (
    <PortalPage title={t("title")} lead={t("lead")}>
      <QueryFilters path="/staff/reports" columns={2} filters={[{ name: "period", label: t("period"), value: period, defaultValue: "30d", options: GIVING_PERIODS.map((p) => ({ value: p, label: tp(p) })) }]} />

      {canEvents ? (
        <section aria-labelledby="report-events" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <Heading level={2} size="xl" id="report-events">
              {t("events.heading")}
            </Heading>
            {events.length ? <DownloadLink report="events" period={period} label={t("events.heading")} /> : null}
          </div>
          <p className="m-0 text-ink-soft">{t("events.lead")}</p>
          <StatList className="md:grid-cols-3">
            <Stat value={n(events.length)} label={t("events.stats.events")} />
            <Stat value={n(totals.checkedIn)} label={t("events.stats.checkedIn")} />
            <Stat value={hours(totals.volunteerMinutes)} label={t("events.stats.hours")} />
          </StatList>
          {events.length ? (
            <Table caption={t("events.caption", { period: periodName })} hideCaption>
              <TableHead>
                <tr>
                  <Th>{t("events.columns.event")}</Th>
                  <Th>{t("events.columns.date")}</Th>
                  <Th>{t("events.columns.signedUp")}</Th>
                  <Th>{t("events.columns.checkedIn")}</Th>
                  <Th>{t("events.columns.noShow")}</Th>
                  <Th>{t("events.columns.cancelled")}</Th>
                  <Th>{t("events.columns.removed")}</Th>
                  <Th>{t("events.columns.hours")}</Th>
                </tr>
              </TableHead>
              <tbody>
                {events.map((row) => (
                  <tr key={row.eventId}>
                    <Td>
                      <span className="font-semibold text-ink">{row.title}</span>
                    </Td>
                    <Td>{shortDate(row.startsAt)}</Td>
                    <Td>{n(row.signedUp)}</Td>
                    <Td>{n(row.checkedIn)}</Td>
                    <Td>{n(row.noShow)}</Td>
                    <Td>{n(row.cancelled)}</Td>
                    <Td>{n(row.removedAtCutoff)}</Td>
                    <Td>{hours(row.volunteerMinutes)}</Td>
                  </tr>
                ))}
                <tr>
                  <Td>
                    <span className="font-semibold text-ink">{t("events.total")}</span>
                  </Td>
                  <Td>{null}</Td>
                  <Td>{n(totals.signedUp)}</Td>
                  <Td>{n(totals.checkedIn)}</Td>
                  <Td>{n(totals.noShow)}</Td>
                  <Td>{n(totals.cancelled)}</Td>
                  <Td>{n(totals.removedAtCutoff)}</Td>
                  <Td>
                    <span className="font-semibold text-ink">{hours(totals.volunteerMinutes)}</span>
                  </Td>
                </tr>
              </tbody>
            </Table>
          ) : (
            <p className="m-0 text-ink-soft">{t("events.empty")}</p>
          )}
        </section>
      ) : null}

      {giving ? (
        <>
          <p className="m-0 text-ink-soft">{t("giving.lead")}</p>
          <GivingTable
            id="report-designation"
            title={t("giving.designation")}
            caption={t("giving.designationCaption", { period: periodName })}
            rows={giving.designation}
            label={designationLabel}
            report="designation"
            period={period}
          />
          <GivingTable
            id="report-campaign"
            title={t("giving.campaign")}
            caption={t("giving.campaignCaption", { period: periodName })}
            rows={giving.campaign}
            label={(key) => key || t("giving.noCampaign")}
            report="campaign"
            period={period}
          />
        </>
      ) : null}
    </PortalPage>
  );
}
