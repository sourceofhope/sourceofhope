import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { ExternalLink, TextLink } from "@/components/ui/link";
import { Table, TableHead, Td, Th } from "@/components/ui/table";
import { formatDate, formatMoney, formatTime } from "@/i18n/format";
import { designationLabel } from "@/lib/giving/receipt";
import { dashboardUrl, paymentState, type PaymentState } from "@/lib/giving/ops";
import type { PaymentListRow } from "@/lib/giving/portal";

/* Shared pieces of the portal's Giving pages (slice 7.1). */

export const money = (cents: number) => formatMoney(cents / 100, "en-US", { cents: true });
export const givingDate = (iso: string) => formatDate(new Date(iso), "en-US", "medium");

export const STORE_TONE = { pending: "neutral", paid: "warning", processing: "info", fulfilled: "success", canceled: "neutral", refunded: "neutral" } as const;

export const INQUIRY_TONE ={ new: "warning", assigned: "info", contacted: "info", follow_up: "warning", closed: "neutral" } as const;

export const SUBSCRIPTION_TONE ={ active: "success", past_due: "danger", canceled: "neutral", incomplete: "warning" } as const;

const STATE_TONE: Record<PaymentState, "success" | "info" | "danger" | "warning" | "neutral"> = {
  succeeded: "success",
  recovered: "info",
  failed: "danger",
  pending: "warning",
  refunded: "neutral",
  partially_refunded: "neutral",
};

export async function PaymentStateBadge({ status, failedAt }: { status: string; failedAt: string | null }) {
  const t = await getTranslations("Staff.giving.state");
  const state = paymentState({ status, failed_at: failedAt });
  return <Badge tone={STATE_TONE[state]}>{t(state)}</Badge>;
}

export async function ProviderLink({ provider, providerRef, testMode }: { provider: string; providerRef: string; testMode: boolean }) {
  const t = await getTranslations("Staff.giving");
  const url = dashboardUrl(provider, providerRef, testMode);
  if (url) {
    return (
      <ExternalLink href={url as `https://${string}`} newTab>
        {t("stripe")}
      </ExternalLink>
    );
  }
  return <span className="text-sm break-all text-ink-soft">{t("paypalOrder", { ref: providerRef })}</span>;
}

/** The payments table: on the Payments page with donors and types, on a subscription's page without. */
export async function PaymentsTable({ rows, caption, testMode, compact = false }: { rows: PaymentListRow[]; caption: string; testMode: boolean; compact?: boolean }) {
  const t = await getTranslations("Staff.giving");
  return (
    <Table caption={caption} hideCaption>
      <TableHead>
        <tr>
          <Th>{t("columns.date")}</Th>
          {compact ? null : <Th>{t("columns.donor")}</Th>}
          <Th>{t("columns.amount")}</Th>
          {compact ? null : <Th>{t("columns.type")}</Th>}
          <Th>{t("columns.status")}</Th>
          <Th>{t("columns.record")}</Th>
        </tr>
      </TableHead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <Td>
              <span className="flex flex-col gap-1 whitespace-nowrap">
                <span>{givingDate(row.createdAt)}</span>
                <span className="text-sm text-ink-soft">{formatTime(new Date(row.createdAt), "en-US")}</span>
              </span>
            </Td>
            {compact ? null : (
              <Td>
                <span className="flex flex-col gap-1">
                  <span className="font-semibold text-ink">{row.donor ?? t("noDonor")}</span>
                  {row.email ? <span className="text-sm wrap-anywhere text-ink-soft">{row.email}</span> : null}
                </span>
              </Td>
            )}
            <Td>
              <span className="flex flex-col gap-1">
                <span className="font-semibold text-ink tabular-nums">{money(row.amountCents)}</span>
                {row.feeCoveredCents > 0 ? <span className="text-sm text-ink-soft">{t("feeCovered", { amount: money(row.feeCoveredCents) })}</span> : null}
                {row.refundedCents > 0 ? <span className="text-sm text-ink-soft">{t("refundedAmount", { amount: money(row.refundedCents) })}</span> : null}
              </span>
            </Td>
            {compact ? null : (
              <Td>
                <span className="flex flex-col gap-1">
                  {row.subscriptionId ? (
                    <TextLink href={`/staff/giving/monthly/${row.subscriptionId}`}>{t(`kind.${row.kind as "gift"}`)}</TextLink>
                  ) : (
                    <span>{t(`kind.${row.kind as "gift"}`)}</span>
                  )}
                  <span className="text-sm text-ink-soft">{designationLabel(row.designation)}</span>
                  {row.tribute ? (
                    <span className="text-sm text-ink-soft">{t(`tribute.${row.tribute.type as "honor"}`, { name: row.tribute.name })}</span>
                  ) : null}
                </span>
              </Td>
            )}
            <Td>
              <span className="flex flex-col items-start gap-1">
                <PaymentStateBadge status={row.status} failedAt={row.failedAt} />
                {row.failedAt && row.status !== "failed" ? <span className="text-sm text-ink-soft">{t("failedOn", { date: givingDate(row.failedAt) })}</span> : null}
              </span>
            </Td>
            <Td>
              <ProviderLink provider={row.provider} providerRef={row.providerRef} testMode={testMode} />
            </Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
