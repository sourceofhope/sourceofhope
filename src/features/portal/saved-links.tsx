import { getTranslations } from "next-intl/server";
import { Heading } from "@/components/ui/heading";
import { Table, TableHead, Td, Th } from "@/components/ui/table";
import { db } from "@/lib/db/client";

/** The campaign links made for one event, or the general ones (eventId null), newest first. */
export async function SavedLinks({ eventId }: { eventId: string | null }) {
  const t = await getTranslations("Staff.links");
  let query = db().from("campaign_links").select("id, url, placement, utm_campaign, created_at");
  query = eventId ? query.eq("event_id", eventId) : query.is("event_id", null);
  const { data: recent, error } = await query.order("created_at", { ascending: false }).limit(20);
  if (error) throw new Error(`saved links: ${error.message}`);
  if (!recent?.length) return null;
  const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/Chicago" });
  return (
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
  );
}
