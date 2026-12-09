import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PortalPage } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import { Heading } from "@/components/ui/heading";
import { TextLink } from "@/components/ui/link";
import { Stat, StatList } from "@/components/ui/stat";
import { Table, TableHead, Td, Th } from "@/components/ui/table";
import { givingDate, money, SUBSCRIPTION_TONE } from "@/features/portal/giving-view";
import { Pager, SectionTabs } from "@/features/portal/list-view";
import { QueryFilters } from "@/features/portal/query-filters";
import { formatNumber } from "@/i18n/format";
import { requirePermissionPage } from "@/lib/auth/guard";
import { paymentState, parsePage, parseSubscriptionFilter, SUBSCRIPTION_FILTERS } from "@/lib/giving/ops";
import { listSubscriptions, subscriptionTotals, tierNamer } from "@/lib/giving/portal";

export const metadata: Metadata = { title: "Monthly gifts and sponsors" };

const KINDS = ["monthly_gift", "business_sponsor"] as const;

/*
 * /staff/giving/monthly (slice 7.1, giving.view): monthly gifts and
 * sponsorships with what they bring in each month, which are past due, and
 * each one's latest payment. A row opens its payment history.
 */
export default async function MonthlyGivingPage({ searchParams }: { searchParams: Promise<{ kind?: string; status?: string; page?: string }> }) {
  await requirePermissionPage("giving.view", "/staff/giving/monthly");
  const t = await getTranslations("Staff.giving");
  const params = await searchParams;
  const kind = KINDS.find((k) => k === params.kind) ?? null;
  const status = parseSubscriptionFilter(params.status);
  const page = parsePage(params.page);
  const [{ rows, total }, totals, tierName] = await Promise.all([listSubscriptions({ kind, status, page }), subscriptionTotals(), tierNamer()]);
  const n = (value: number) => formatNumber(value, "en-US");
  const both = (key: "past_due" | "canceled") => totals.monthly_gift[key].count + totals.business_sponsor[key].count;

  return (
    <PortalPage title={t("title")} lead={t("lead")}>
      <SectionTabs
        label={t("tabs.label")}
        items={[
          { href: "/staff/giving", label: t("tabs.payments"), current: false },
          { href: "/staff/giving/monthly", label: t("tabs.monthly"), current: true },
        ]}
      />
      <section aria-labelledby="monthly-totals" className="flex flex-col gap-4">
        <Heading level={2} size="xl" id="monthly-totals">
          {t("monthly.totalsHeading")}
        </Heading>
        <StatList>
          <Stat value={money(totals.monthly_gift.active.monthlyCents)} label={t("monthly.activeMonthly", { count: totals.monthly_gift.active.count })} />
          <Stat value={money(totals.business_sponsor.active.monthlyCents)} label={t("monthly.activeSponsors", { count: totals.business_sponsor.active.count })} />
          <Stat value={n(both("past_due"))} label={t("monthly.pastDue")} />
          <Stat value={n(both("canceled"))} label={t("monthly.canceled")} />
        </StatList>
      </section>
      <QueryFilters
        path="/staff/giving/monthly"
        columns={2}
        filters={[
          {
            name: "kind",
            label: t("monthly.filters.kind"),
            value: kind ?? "all",
            defaultValue: "all",
            options: [{ value: "all", label: t("monthly.filters.allKinds") }, ...KINDS.map((k) => ({ value: k, label: t(`monthly.kinds.${k}`) }))],
          },
          {
            name: "status",
            label: t("monthly.filters.status"),
            value: status ?? "all",
            defaultValue: "all",
            options: [{ value: "all", label: t("monthly.filters.allStatuses") }, ...SUBSCRIPTION_FILTERS.map((s) => ({ value: s, label: t(`monthly.status.${s}`) }))],
          },
        ]}
      />
      {rows.length ? (
        <>
          <Table caption={t("monthly.caption")} hideCaption>
            <TableHead>
              <tr>
                <Th>{t("monthly.columns.who")}</Th>
                <Th>{t("monthly.columns.amount")}</Th>
                <Th>{t("monthly.columns.type")}</Th>
                <Th>{t("monthly.columns.status")}</Th>
                <Th>{t("monthly.columns.last")}</Th>
                <Th>{t("monthly.columns.started")}</Th>
              </tr>
            </TableHead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <Td>
                    <span className="flex flex-col gap-1">
                      <TextLink href={`/staff/giving/monthly/${row.id}`} className="font-semibold">
                        {row.businessName ?? row.donor ?? t("noDonor")}
                      </TextLink>
                      {row.businessName && row.donor ? <span className="text-sm text-ink-soft">{row.donor}</span> : null}
                      {row.email ? <span className="text-sm break-all text-ink-soft">{row.email}</span> : null}
                    </span>
                  </Td>
                  <Td>
                    <span className="font-semibold text-ink tabular-nums">{money(row.amountCents)}</span>
                  </Td>
                  <Td>
                    <span className="flex flex-col gap-1">
                      <span>{t(`monthly.kind.${row.kind}`)}</span>
                      {row.tierKey ? <span className="text-sm text-ink-soft">{t("monthly.level", { level: tierName(row.tierKey) })}</span> : null}
                    </span>
                  </Td>
                  <Td>
                    <Badge tone={SUBSCRIPTION_TONE[row.status as keyof typeof SUBSCRIPTION_TONE] ?? "neutral"}>{t(`monthly.status.${row.status as "active"}`)}</Badge>
                  </Td>
                  <Td>
                    {row.lastPayment
                      ? t("monthly.last", {
                          state: t(`state.${paymentState({ status: row.lastPayment.status, failed_at: row.lastPayment.failedAt })}`),
                          date: givingDate(row.lastPayment.createdAt),
                        })
                      : t("monthly.none")}
                  </Td>
                  <Td>{givingDate(row.createdAt)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pager path="/staff/giving/monthly" params={{ kind, status }} page={page} total={total} />
        </>
      ) : (
        <p className="m-0 text-ink-soft">{t("monthly.empty")}</p>
      )}
    </PortalPage>
  );
}
