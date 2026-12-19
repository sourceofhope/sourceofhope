import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ArrowDownTrayIcon } from "@heroicons/react/24/outline";
import { PortalPage } from "@/components/layout/portal-shell";
import { buttonStyles } from "@/components/ui/button";
import { Heading } from "@/components/ui/heading";
import { Table, TableHead, Td, Th } from "@/components/ui/table";
import { money } from "@/features/portal/format";
import { QueryFilters } from "@/features/portal/query-filters";
import { formatNumber } from "@/i18n/format";
import { requirePermissionPage } from "@/lib/auth/guard";
import { GIVING_PERIODS, parsePeriod, type GivingPeriod } from "@/lib/giving/ops";
import { designationLabel } from "@/lib/giving/receipt";
import type { ReportKey } from "@/lib/reports/report-files";
import { givingReport, type GivingReportRow } from "@/lib/reports/reports";

export const metadata: Metadata = { title: "Giving report" };

/** A plain link, never prefetched: each download is an audited export. */
async function DownloadLink({ report, period, label }: { report: ReportKey; period: GivingPeriod; label: string }) {
  const t = await getTranslations("Staff.reports");
  return (
    <a href={`/staff/toolbox/giving/export?report=${report}&period=${period}`} download className={buttonStyles({ variant: "secondary", size: "sm" })}>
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
 * /staff/toolbox/giving (slice 7.4; design review 2026-12-12): the portal's
 * one giving view, totals by designation and by campaign for a period.
 * Giving itself is managed in Stripe. Each table downloads as CSV; downloads
 * are audited.
 */
export default async function GivingReportPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  await requirePermissionPage("giving.view");
  const t = await getTranslations("Staff.reports");
  const tp = await getTranslations("Staff.reports.periods");
  const period = parsePeriod((await searchParams).period);
  const giving = await givingReport(period, new Date());
  const periodName = tp(period).toLowerCase();

  return (
    <PortalPage title={t("givingTitle")} lead={t("giving.lead")}>
      <QueryFilters path="/staff/toolbox/giving" columns={2} filters={[{ name: "period", label: t("period"), value: period, defaultValue: "30d", options: GIVING_PERIODS.map((p) => ({ value: p, label: tp(p) })) }]} />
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
    </PortalPage>
  );
}
