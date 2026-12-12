import { getTranslations } from "next-intl/server";
import { ExternalLink } from "@/components/ui/link";
import { formatDate, formatMoney } from "@/i18n/format";
import { dashboardUrl } from "@/lib/giving/ops";

/* Shared display pieces for portal pages: money, dates, status colors, provider links. */

export const money = (cents: number) => formatMoney(cents / 100, "en-US", { cents: true });
export const shortDate = (iso: string) => formatDate(new Date(iso), "en-US", "medium");

export const STORE_TONE = { pending: "neutral", paid: "warning", processing: "info", fulfilled: "success", canceled: "neutral", refunded: "neutral" } as const;

export const INQUIRY_TONE = { new: "warning", assigned: "info", contacted: "info", follow_up: "warning", closed: "neutral" } as const;

/** The record in Stripe's dashboard; PayPal orders have no direct link, so their reference shows instead. */
export async function ProviderLink({ provider, providerRef, testMode }: { provider: string; providerRef: string; testMode: boolean }) {
  const t = await getTranslations("Staff.provider");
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
