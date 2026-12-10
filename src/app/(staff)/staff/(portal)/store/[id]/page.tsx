import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PortalPage } from "@/components/layout/portal-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Heading } from "@/components/ui/heading";
import { ExternalLink, TextLink } from "@/components/ui/link";
import { Table, TableHead, Td, Th } from "@/components/ui/table";
import { givingDate, money, ProviderLink, STORE_TONE } from "@/features/portal/giving-view";
import { OrderActions } from "@/features/portal/store-controls";
import { requirePermissionPage } from "@/lib/auth/guard";
import { stripeTestMode } from "@/lib/giving/portal";
import { orderNumber, staffMoves } from "@/lib/store/order-rules";
import { getStoreOrder } from "@/lib/store/orders.server";

export const metadata: Metadata = { title: "Store order" };

/*
 * /staff/store/:id (slice 7.3, store.manage): what was ordered, where it
 * goes, and the next fulfillment step. Status changes are audited.
 */
export default async function StoreOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requirePermissionPage("store.manage", `/staff/store/${id}`);
  const t = await getTranslations("Staff.store");
  const order = await getStoreOrder(id);
  if (!order) notFound();
  const o = order;
  const number = orderNumber(o.id);
  const totals: [string, number][] = [
    [t("detail.subtotal"), o.subtotalCents],
    [t("detail.shipping"), o.shippingCents],
    [t("detail.tax"), o.taxCents],
    ...(o.feeCents ? ([[t("detail.fee"), o.feeCents]] as [string, number][]) : []),
  ];

  return (
    <PortalPage
      title={t("orderTitle", { number })}
      lead={
        <span className="flex flex-wrap items-center gap-3">
          <span>{t("detail.lead", { date: givingDate(o.createdAt), provider: t(`detail.provider.${o.provider}`) })}</span>
          <Badge tone={STORE_TONE[o.status]}>{t(`status.${o.status}`)}</Badge>
        </span>
      }
      actions={<TextLink href="/staff/store">{t("detail.back")}</TextLink>}
    >
      <section aria-labelledby="order-fulfillment" className="flex flex-col gap-4">
        <Heading level={2} size="xl" id="order-fulfillment">
          {t("detail.fulfillment")}
        </Heading>
        {o.status === "pending" ? <Alert tone="info">{t("detail.notPaid")}</Alert> : null}
        {o.fulfilledAt ? (
          <p className="m-0 text-ink">{o.fulfilledBy ? t("detail.fulfilledBy", { date: givingDate(o.fulfilledAt), name: o.fulfilledBy }) : t("detail.fulfilledOn", { date: givingDate(o.fulfilledAt) })}</p>
        ) : null}
        {o.staffNote ? (
          <p className="m-0 text-ink-soft">
            {t("detail.note")}: {o.staffNote}
          </p>
        ) : null}
        <OrderActions key={o.status} orderId={o.id} number={number} status={o.status} moves={staffMoves(o.status)} />
      </section>

      <div className="grid gap-8 md:grid-cols-2">
        <section aria-labelledby="order-ship-to" className="flex flex-col gap-2">
          <Heading level={2} size="xl" id="order-ship-to">
            {t("detail.shipTo")}
          </Heading>
          {o.address.length ? (
            <address className="flex flex-col not-italic text-ink">
              {o.name ? <span className="font-semibold">{o.name}</span> : null}
              {o.address.map((line) => (
                <span key={line}>{line}</span>
              ))}
            </address>
          ) : (
            <p className="m-0 text-ink-soft">{t("detail.noAddress")}</p>
          )}
          {o.shippingMethod ? (
            <p className="m-0 text-ink-soft">
              {t("detail.method")}: {o.shippingMethod}
            </p>
          ) : null}
        </section>
        <section aria-labelledby="order-contact" className="flex flex-col gap-2">
          <Heading level={2} size="xl" id="order-contact">
            {t("detail.contact")}
          </Heading>
          {o.email ? <ExternalLink href={`mailto:${o.email}`}>{o.email}</ExternalLink> : null}
          {o.phone ? <ExternalLink href={`tel:${o.phone.replace(/[^\d+]/g, "")}`}>{o.phone}</ExternalLink> : null}
          <p className="m-0 flex flex-wrap gap-2 text-ink-soft">
            <span>{t("detail.record")}:</span>
            <ProviderLink provider={o.provider} providerRef={o.provider === "stripe" ? (o.paymentRef ?? o.providerRef) : o.providerRef} testMode={stripeTestMode()} />
          </p>
        </section>
      </div>

      <section aria-labelledby="order-items" className="flex flex-col gap-4">
        <Heading level={2} size="xl" id="order-items">
          {t("detail.items")}
        </Heading>
        <Table caption={t("detail.itemsCaption", { number })} hideCaption>
          <TableHead>
            <tr>
              <Th>{t("detail.item")}</Th>
              <Th>{t("detail.size")}</Th>
              <Th>{t("detail.quantity")}</Th>
              <Th>{t("detail.price")}</Th>
              <Th>{t("detail.lineTotal")}</Th>
            </tr>
          </TableHead>
          <tbody>
            {o.items.map((item) => (
              <tr key={item.id}>
                <Td>
                  <span className="font-semibold text-ink">{item.title}</span>
                </Td>
                <Td>{item.size ?? "—"}</Td>
                <Td>{item.quantity}</Td>
                <Td>{money(item.unitPriceCents)}</Td>
                <Td>{money(item.unitPriceCents * item.quantity)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
        <dl className="m-0 flex flex-col gap-1 self-end text-end">
          {totals.map(([label, cents]) => (
            <div key={label} className="flex justify-end gap-6 text-ink-soft">
              <dt>{label}</dt>
              <dd className="m-0 tabular-nums">{money(cents)}</dd>
            </div>
          ))}
          <div className="flex justify-end gap-6 font-semibold text-ink">
            <dt>{t("detail.total")}</dt>
            <dd className="m-0 tabular-nums">{money(o.totalCents)}</dd>
          </div>
        </dl>
      </section>
    </PortalPage>
  );
}
