import "server-only";
import { getTranslations } from "next-intl/server";
import { formatDate } from "@/i18n/format";
import type { GivingPeriod } from "@/lib/giving/ops";
import { designationLabel } from "@/lib/giving/receipt";
import { tableCsv } from "@/lib/volunteer/summary-csv";
import { eventReport, givingReport, hours, type GivingReportRow } from "./reports";

/* The reports as CSV files (slice 7.4). Amounts in dollars, hours with one decimal. */

export const REPORTS = ["events", "designation", "campaign"] as const;
export type ReportKey = (typeof REPORTS)[number];

const dollars = (cents: number) => (cents / 100).toFixed(2);

export async function reportCsv(report: ReportKey, period: GivingPeriod, now: Date): Promise<{ fileName: string; body: string }> {
  const t = await getTranslations({ locale: "en-US", namespace: "Staff.reports" });
  const stamp = now.toISOString().slice(0, 10);
  const fileName = `${t(`csv.${report}`)}-${period}-${stamp}.csv`;
  if (report === "events") {
    const rows = await eventReport(period, now);
    const c = (key: "event" | "date" | "signedUp" | "checkedIn" | "noShow" | "cancelled" | "removed" | "hours") => t(`events.columns.${key}`);
    return {
      fileName,
      body: tableCsv(
        [c("event"), c("date"), c("signedUp"), c("checkedIn"), c("noShow"), c("cancelled"), c("removed"), c("hours")],
        rows.map((r) => [r.title, formatDate(new Date(r.startsAt), "en-US", "medium"), r.signedUp, r.checkedIn, r.noShow, r.cancelled, r.removedAtCutoff, hours(r.volunteerMinutes)]),
      ),
    };
  }
  const giving = await givingReport(period, now);
  const rows: GivingReportRow[] = giving[report];
  const label = (key: string) => (report === "designation" ? designationLabel(key) : key || t("giving.noCampaign"));
  const g = (key: "designation" | "campaign" | "payments" | "received" | "refunded" | "net") => t(`giving.columns.${key}`);
  return {
    fileName,
    body: tableCsv(
      [g(report), g("payments"), g("received"), g("refunded"), g("net")],
      rows.map((r) => [label(r.key), r.payments, dollars(r.receivedCents), dollars(r.refundedCents), dollars(r.receivedCents - r.refundedCents)]),
    ),
  };
}
