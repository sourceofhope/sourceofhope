import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PortalPage } from "@/components/layout/portal-shell";
import { Table, TableHead, Td, Th } from "@/components/ui/table";
import { requirePermissionPage } from "@/lib/auth/guard";
import { db } from "@/lib/db/client";

export const metadata: Metadata = { title: "Audit log" };

function summary(value: unknown): string {
  if (value === null || value === undefined) return "";
  return JSON.stringify(value).slice(0, 200);
}

/* /staff/audit (slice 5.2): the latest audited changes, newest first. Read-only; the log is append-only. */
export default async function AuditPage() {
  await requirePermissionPage("people.manage", "/staff/audit");
  const t = await getTranslations("Staff.audit");
  const { data: entries, error } = await db()
    .from("audit_log")
    .select("id, at, action, target_type, target_id, before, after, actor_kind, staff_users!audit_log_actor_staff_id_fkey (name)")
    .order("at", { ascending: false })
    .limit(200);
  if (error) throw new Error(`audit: ${error.message}`);
  const when = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Chicago" });

  return (
    <PortalPage title={t("title")} lead={t("lead")}>
      <Table caption={t("caption")} hideCaption>
        <TableHead>
          <tr>
            <Th>{t("when")}</Th>
            <Th>{t("who")}</Th>
            <Th>{t("what")}</Th>
            <Th>{t("before")}</Th>
            <Th>{t("after")}</Th>
          </tr>
        </TableHead>
        <tbody>
          {(entries ?? []).map((entry) => (
            <tr key={entry.id}>
              <Td>{when.format(new Date(entry.at))}</Td>
              <Td>{entry.staff_users?.name ?? t("system")}</Td>
              <Td>
                <code className="text-ink">{entry.action}</code>
              </Td>
              <Td>
                <code className="text-xs break-all">{summary(entry.before)}</code>
              </Td>
              <Td>
                <code className="text-xs break-all">{summary(entry.after)}</code>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </PortalPage>
  );
}
