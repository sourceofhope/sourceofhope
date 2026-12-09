import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PortalPage } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import { Heading } from "@/components/ui/heading";
import { ExternalLink, TextLink } from "@/components/ui/link";
import { givingDate, money, PaymentsTable, SUBSCRIPTION_TONE } from "@/features/portal/giving-view";
import { requirePermissionPage } from "@/lib/auth/guard";
import { dashboardUrl } from "@/lib/giving/ops";
import { getSubscription, stripeTestMode, tierNamer } from "@/lib/giving/portal";
import { designationLabel } from "@/lib/giving/receipt";

export const metadata: Metadata = { title: "Monthly gift" };

/*
 * /staff/giving/monthly/:id (slice 7.1, giving.view): one monthly gift or
 * sponsorship, what it's for, and every payment it has made or tried to
 * make, failed and recovered ones included, with links into Stripe.
 */
export default async function SubscriptionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requirePermissionPage("giving.view", `/staff/giving/monthly/${id}`);
  const t = await getTranslations("Staff.giving");
  const subscription = await getSubscription(id);
  if (!subscription) notFound();
  const tierName = await tierNamer();
  const testMode = stripeTestMode();
  const s = subscription;
  const kind = t(`monthly.kind.${s.kind}`);
  const stripe = (ref: string | null) => (ref ? dashboardUrl(s.provider, ref, testMode) : null);
  const subscriptionUrl = stripe(s.providerRef);
  const customerUrl = stripe(s.customerRef);

  const facts: [string, ReactNode][] = [];
  if (s.businessName) facts.push([t("detail.business"), s.businessName]);
  facts.push([t("detail.donor"), s.donor ?? t("noDonor")]);
  if (s.email) facts.push([t("detail.email"), <span key="email" className="break-all">{s.email}</span>]);
  facts.push([t("detail.amount"), money(s.amountCents)]);
  if (s.tierKey) facts.push([t("detail.level"), tierName(s.tierKey)]);
  if (s.kind === "business_sponsor") facts.push([t("detail.logo"), s.logoListingConsent ? t("detail.logoYes") : t("detail.logoNo")]);
  if (s.kind === "monthly_gift") facts.push([t("detail.designation"), designationLabel(s.designation)]);
  if (s.tribute) facts.push([t("detail.tribute"), t(`tribute.${s.tribute.type as "honor"}`, { name: s.tribute.name })]);
  facts.push([
    t("detail.status"),
    <Badge key="status" tone={SUBSCRIPTION_TONE[s.status as keyof typeof SUBSCRIPTION_TONE] ?? "neutral"}>{t(`monthly.status.${s.status as "active"}`)}</Badge>,
  ]);
  if (s.canceledAt) facts.push([t("detail.canceled"), givingDate(s.canceledAt)]);

  return (
    <PortalPage
      title={s.businessName ?? s.donor ?? t("noDonor")}
      lead={t("detail.lead", { kind, date: givingDate(s.createdAt) })}
      actions={<TextLink href="/staff/giving/monthly">{t("detail.back")}</TextLink>}
    >
      <section aria-labelledby="subscription-facts" className="flex flex-col gap-4">
        <Heading level={2} size="xl" id="subscription-facts">
          {t("detail.facts")}
        </Heading>
        <dl className="m-0 grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
          {facts.map(([label, value]) => (
            <div key={label} className="flex flex-col gap-1">
              <dt className="text-sm text-ink-soft">{label}</dt>
              <dd className="m-0 font-semibold text-ink">{value}</dd>
            </div>
          ))}
        </dl>
        {subscriptionUrl || customerUrl ? (
          <p className="m-0 flex flex-wrap gap-x-6 gap-y-2">
            <span className="text-ink-soft">{t("detail.records")}</span>
            {subscriptionUrl ? (
              <ExternalLink href={subscriptionUrl as `https://${string}`} newTab>
                {t("detail.subscription")}
              </ExternalLink>
            ) : null}
            {customerUrl ? (
              <ExternalLink href={customerUrl as `https://${string}`} newTab>
                {t("detail.customer")}
              </ExternalLink>
            ) : null}
          </p>
        ) : null}
      </section>
      <section aria-labelledby="subscription-payments" className="flex flex-col gap-4">
        <Heading level={2} size="xl" id="subscription-payments">
          {t("detail.payments")}
        </Heading>
        {s.payments.length ? (
          <PaymentsTable rows={s.payments} caption={t("detail.paymentsCaption", { kind: kind.toLowerCase() })} testMode={testMode} compact />
        ) : (
          <p className="m-0 text-ink-soft">{t("detail.noPayments")}</p>
        )}
      </section>
    </PortalPage>
  );
}
