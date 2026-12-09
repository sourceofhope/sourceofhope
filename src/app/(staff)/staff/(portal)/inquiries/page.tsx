import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PortalPage } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import { TextLink } from "@/components/ui/link";
import { Table, TableHead, Td, Th } from "@/components/ui/table";
import { givingDate, INQUIRY_TONE } from "@/features/portal/giving-view";
import { Pager } from "@/features/portal/list-view";
import { QueryFilters } from "@/features/portal/query-filters";
import { requirePermissionPage } from "@/lib/auth/guard";
import { listInquiries } from "@/lib/giving/inquiry-queue";
import { INQUIRY_FILTERS, INQUIRY_TYPES, parseInquiryFilter, parseInquiryType } from "@/lib/giving/inquiry-rules";
import { parsePage } from "@/lib/giving/ops";
import { tierNamer } from "@/lib/giving/portal";

export const metadata: Metadata = { title: "Inquiries" };

/*
 * /staff/inquiries (slice 7.2, inquiries.manage): planned-giving and
 * sponsor inquiries. Open ones first, oldest at the top, so nothing waits
 * unseen. Each opens to its contact details, status, owner and notes.
 */
export default async function InquiriesPage({ searchParams }: { searchParams: Promise<{ status?: string; type?: string; owner?: string; page?: string }> }) {
  const { staff } = await requirePermissionPage("inquiries.manage", "/staff/inquiries");
  const t = await getTranslations("Staff.inquiries");
  const params = await searchParams;
  const filter = parseInquiryFilter(params.status);
  const type = parseInquiryType(params.type);
  const mine = params.owner === "mine";
  const page = parsePage(params.page);
  const [{ rows, total }, tierName] = await Promise.all([listInquiries({ filter, type, mine: mine ? staff.id : null, page }), tierNamer()]);

  return (
    <PortalPage title={t("title")} lead={t("lead")}>
      <QueryFilters
        path="/staff/inquiries"
        filters={[
          { name: "status", label: t("filters.status"), value: filter, defaultValue: "open", options: INQUIRY_FILTERS.map((f) => ({ value: f, label: t(`statusFilter.${f}`) })) },
          {
            name: "type",
            label: t("filters.type"),
            value: type ?? "all",
            defaultValue: "all",
            options: [{ value: "all", label: t("filters.allTypes") }, ...INQUIRY_TYPES.map((k) => ({ value: k, label: t(`types.${k}`) }))],
          },
          {
            name: "owner",
            label: t("filters.owner"),
            value: mine ? "mine" : "anyone",
            defaultValue: "anyone",
            options: [
              { value: "anyone", label: t("filters.anyone") },
              { value: "mine", label: t("filters.mine") },
            ],
          },
        ]}
      />
      {rows.length ? (
        <>
          <Table caption={t("caption")} hideCaption>
            <TableHead>
              <tr>
                <Th>{t("columns.who")}</Th>
                <Th>{t("columns.type")}</Th>
                <Th>{t("columns.status")}</Th>
                <Th>{t("columns.owner")}</Th>
                <Th>{t("columns.received")}</Th>
              </tr>
            </TableHead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <Td>
                    <span className="flex flex-col gap-1">
                      <TextLink href={`/staff/inquiries/${row.id}`} className="font-semibold">
                        {row.name ?? t("noName")}
                      </TextLink>
                      {row.businessName ? <span className="text-sm text-ink-soft">{row.businessName}</span> : null}
                      {row.preferredContact ? <span className="text-sm text-ink-soft">{t(`prefers.${row.preferredContact}`)}</span> : null}
                    </span>
                  </Td>
                  <Td>
                    <span className="flex flex-col gap-1">
                      <span>{t(`type.${row.type}`)}</span>
                      {row.tierKey ? <span className="text-sm text-ink-soft">{t("level", { level: tierName(row.tierKey) })}</span> : null}
                    </span>
                  </Td>
                  <Td>
                    <Badge tone={INQUIRY_TONE[row.status]}>{t(`status.${row.status}`)}</Badge>
                  </Td>
                  <Td>{row.owner ?? <span className="text-ink-soft">{t("noOwner")}</span>}</Td>
                  <Td>{givingDate(row.createdAt)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pager path="/staff/inquiries" params={{ status: filter === "open" ? null : filter, type, owner: mine ? "mine" : null }} page={page} total={total} />
        </>
      ) : (
        <p className="m-0 text-ink-soft">{t("empty")}</p>
      )}
    </PortalPage>
  );
}
