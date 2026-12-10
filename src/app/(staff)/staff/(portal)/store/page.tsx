import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PortalPage } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import { TextLink } from "@/components/ui/link";
import { Table, TableHead, Td, Th } from "@/components/ui/table";
import { givingDate, money, STORE_TONE } from "@/features/portal/giving-view";
import { Pager } from "@/features/portal/list-view";
import { QueryFilters } from "@/features/portal/query-filters";
import { requirePermissionPage } from "@/lib/auth/guard";
import { parsePage } from "@/lib/giving/ops";
import { orderNumber, parseStoreFilter, STORE_FILTERS } from "@/lib/store/order-rules";
import { listStoreOrders } from "@/lib/store/orders.server";

export const metadata: Metadata = { title: "Store orders" };

/*
 * /staff/store (slice 7.3, store.manage): store orders, opening on what's
 * paid and still to ship, oldest first. Each opens to its items, shipping
 * address and fulfillment steps.
 */
export default async function StoreOrdersPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  await requirePermissionPage("store.manage", "/staff/store");
  const t = await getTranslations("Staff.store");
  const params = await searchParams;
  const filter = parseStoreFilter(params.status);
  const page = parsePage(params.page);
  const { rows, total, toFulfill } = await listStoreOrders({ filter, page });

  return (
    <PortalPage title={t("title")} lead={t("lead")}>
      <p className="m-0 font-semibold text-ink">{t("waiting", { count: toFulfill })}</p>
      <QueryFilters
        path="/staff/store"
        columns={2}
        filters={[{ name: "status", label: t("filters.status"), value: filter, defaultValue: "to_fulfill", options: STORE_FILTERS.map((f) => ({ value: f, label: t(`statusFilter.${f}`) })) }]}
      />
      {rows.length ? (
        <>
          <Table caption={t("caption")} hideCaption>
            <TableHead>
              <tr>
                <Th>{t("columns.order")}</Th>
                <Th>{t("columns.customer")}</Th>
                <Th>{t("columns.items")}</Th>
                <Th>{t("columns.total")}</Th>
                <Th>{t("columns.status")}</Th>
                <Th>{t("columns.placed")}</Th>
              </tr>
            </TableHead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <Td>
                    <TextLink href={`/staff/store/${row.id}`} className="font-semibold tabular-nums">
                      {orderNumber(row.id)}
                    </TextLink>
                  </Td>
                  <Td>
                    <span className="flex flex-col gap-1">
                      <span className="text-ink">{row.name ?? t("noName")}</span>
                      {row.email ? <span className="text-sm wrap-anywhere text-ink-soft">{row.email}</span> : null}
                    </span>
                  </Td>
                  <Td>{t("items", { count: row.itemCount })}</Td>
                  <Td>
                    <span className="font-semibold text-ink tabular-nums">{money(row.totalCents)}</span>
                  </Td>
                  <Td>
                    <Badge tone={STORE_TONE[row.status]}>{t(`status.${row.status}`)}</Badge>
                  </Td>
                  <Td>{givingDate(row.createdAt)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pager path="/staff/store" params={{ status: filter === "to_fulfill" ? null : filter }} page={page} total={total} />
        </>
      ) : (
        <p className="m-0 text-ink-soft">{t("empty")}</p>
      )}
    </PortalPage>
  );
}
