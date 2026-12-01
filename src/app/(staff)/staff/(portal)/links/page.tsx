import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PortalPage } from "@/components/layout/portal-shell";
import { Heading } from "@/components/ui/heading";
import { Table, TableHead, Td, Th } from "@/components/ui/table";
import { LinkBuilder, type LinkEvent } from "@/features/portal/link-builder";
import { requirePermissionPage } from "@/lib/auth/guard";
import { db } from "@/lib/db/client";
import { env } from "@/lib/env.server";

export const metadata: Metadata = { title: "Links & QR codes" };

/* /staff/links (slice 5.5): campaign links and QR codes with the right UTMs. events.publish. */
export default async function LinksPage() {
  await requirePermissionPage("events.publish", "/staff/links");
  const t = await getTranslations("Staff.links");
  const { data: rows, error } = await db()
    .from("events")
    .select("id, slug, event_texts (locale, title), event_shifts (id)")
    .eq("status", "published")
    .gte("ends_at", new Date().toISOString())
    .order("starts_at")
    .limit(50);
  if (error) throw new Error(`links events: ${error.message}`);
  const events: LinkEvent[] = (rows ?? []).map((e) => ({
    id: e.id,
    slug: e.slug,
    title: e.event_texts.find((x) => x.locale === "en")?.title ?? e.slug,
    hasShifts: e.event_shifts.length > 0,
  }));
  const { data: recent } = await db().from("campaign_links").select("id, url, placement, utm_campaign, created_at").order("created_at", { ascending: false }).limit(20);
  const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/Chicago" });

  return (
    <PortalPage title={t("title")} lead={t("lead")}>
      <LinkBuilder events={events} siteUrl={env().NEXT_PUBLIC_SITE_URL ?? "https://thesourceofhope.org"} />
      {recent?.length ? (
        <section aria-labelledby="saved-links" className="flex flex-col gap-4">
          <Heading level={2} size="xl" id="saved-links">
            {t("saved")}
          </Heading>
          <Table caption={t("saved")} hideCaption>
            <TableHead>
              <tr>
                <Th>{t("columns.campaign")}</Th>
                <Th>{t("columns.placement")}</Th>
                <Th>{t("columns.link")}</Th>
                <Th>{t("columns.created")}</Th>
              </tr>
            </TableHead>
            <tbody>
              {recent.map((row) => (
                <tr key={row.id}>
                  <Td>{row.utm_campaign}</Td>
                  <Td>{t(`placements.${row.placement as "print"}`)}</Td>
                  <Td>
                    <code className="text-xs break-all">{row.url}</code>
                  </Td>
                  <Td>{date.format(new Date(row.created_at))}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </section>
      ) : null}
    </PortalPage>
  );
}
