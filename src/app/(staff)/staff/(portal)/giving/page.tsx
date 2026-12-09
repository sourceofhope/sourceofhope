import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PortalPage } from "@/components/layout/portal-shell";
import { Heading } from "@/components/ui/heading";
import { Stat, StatList } from "@/components/ui/stat";
import { money, PaymentsTable } from "@/features/portal/giving-view";
import { Pager, SectionTabs } from "@/features/portal/list-view";
import { QueryFilters } from "@/features/portal/query-filters";
import { formatNumber } from "@/i18n/format";
import { requirePermissionPage } from "@/lib/auth/guard";
import { GIVING_KINDS, GIVING_PERIODS, PAYMENT_FILTERS, parseKind, parsePage, parsePaymentFilter, parsePeriod } from "@/lib/giving/ops";
import { listPayments, stripeTestMode } from "@/lib/giving/portal";

export const metadata: Metadata = { title: "Giving" };

/*
 * /staff/giving (slice 7.1, giving.view): every gift and monthly or
 * sponsorship payment for a period, with totals counted in Postgres. Failed
 * payments that later went through read "Recovered". Each row links to the
 * record in Stripe.
 */
export default async function GivingPage({ searchParams }: { searchParams: Promise<{ period?: string; kind?: string; status?: string; page?: string }> }) {
  await requirePermissionPage("giving.view", "/staff/giving");
  const t = await getTranslations("Staff.giving");
  const params = await searchParams;
  const period = parsePeriod(params.period);
  const kind = parseKind(params.kind);
  const status = parsePaymentFilter(params.status);
  const page = parsePage(params.page);
  const { rows, total, summary } = await listPayments({ period, kind, status, page, now: new Date() });
  const n = (value: number) => formatNumber(value, "en-US");

  return (
    <PortalPage title={t("title")} lead={t("lead")}>
      <SectionTabs
        label={t("tabs.label")}
        items={[
          { href: "/staff/giving", label: t("tabs.payments"), current: true },
          { href: "/staff/giving/monthly", label: t("tabs.monthly"), current: false },
        ]}
      />
      <QueryFilters
        path="/staff/giving"
        filters={[
          { name: "period", label: t("filters.period"), value: period, defaultValue: "30d", options: GIVING_PERIODS.map((p) => ({ value: p, label: t(`periods.${p}`) })) },
          {
            name: "kind",
            label: t("filters.kind"),
            value: kind ?? "all",
            defaultValue: "all",
            options: [{ value: "all", label: t("filters.allKinds") }, ...Object.keys(GIVING_KINDS).map((k) => ({ value: k, label: t(`kinds.${k as "gift"}`) }))],
          },
          {
            name: "status",
            label: t("filters.status"),
            value: status ?? "all",
            defaultValue: "all",
            options: [{ value: "all", label: t("filters.allStatuses") }, ...PAYMENT_FILTERS.map((s) => ({ value: s, label: t(`statuses.${s}`) }))],
          },
        ]}
      />
      <section aria-labelledby="giving-totals" className="flex flex-col gap-4">
        <Heading level={2} size="xl" id="giving-totals">
          {t("totals.heading", { period: t(`periods.${period}`).toLowerCase() })}
        </Heading>
        <StatList>
          <Stat label={t("totals.received")} value={money(summary.received_cents)} />
          <Stat label={t("totals.refunded")} value={money(summary.refunded_cents)} />
          <Stat label={t("totals.net")} value={money(summary.received_cents - summary.refunded_cents)} />
          <Stat label={t("totals.failed")} value={n(summary.failed_count)} />
        </StatList>
        <p className="m-0 text-ink-soft">
          {t("totals.line", { count: summary.received_count, recovered: summary.recovered_count, pending: summary.pending_count })}
        </p>
      </section>
      {rows.length ? (
        <>
          <PaymentsTable rows={rows} caption={t("caption")} testMode={stripeTestMode()} />
          <Pager path="/staff/giving" params={{ period: period === "30d" ? null : period, kind, status }} page={page} total={total} />
        </>
      ) : (
        <p className="m-0 text-ink-soft">{t("empty")}</p>
      )}
    </PortalPage>
  );
}
