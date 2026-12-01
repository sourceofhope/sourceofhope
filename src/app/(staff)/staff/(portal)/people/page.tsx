import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PortalPage } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import { Heading } from "@/components/ui/heading";
import { TextLink } from "@/components/ui/link";
import { Table, TableHead, Td, Th } from "@/components/ui/table";
import { InviteForm } from "@/features/portal/people-controls";
import { requirePermissionPage } from "@/lib/auth/guard";
import { db } from "@/lib/db/client";

export const metadata: Metadata = { title: "People & Access" };

/* /staff/people (slice 5.2): everyone with a staff account, and invites. people.manage with a second factor. */
export default async function PeoplePage() {
  await requirePermissionPage("people.manage", "/staff/people");
  const t = await getTranslations("Staff.people");
  const { data: staff, error } = await db()
    .from("staff_users")
    .select("id, name, email, active, is_admin, last_sign_in_at, staff_permissions!staff_permissions_staff_id_fkey (permission_key)")
    .order("active", { ascending: false })
    .order("name");
  if (error) throw new Error(`people: ${error.message}`);
  const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/Chicago" });

  return (
    <PortalPage title={t("title")} lead={t("lead")}>
      <Table caption={t("caption")} hideCaption>
        <TableHead>
          <tr>
            <Th>{t("columns.name")}</Th>
            <Th>{t("columns.email")}</Th>
            <Th>{t("columns.access")}</Th>
            <Th>{t("columns.lastSignIn")}</Th>
          </tr>
        </TableHead>
        <tbody>
          {(staff ?? []).map((person) => (
            <tr key={person.id}>
              <Td>
                <TextLink href={`/staff/people/${person.id}`}>{person.name}</TextLink>
              </Td>
              <Td>{person.email}</Td>
              <Td>
                {!person.active ? (
                  <Badge tone="neutral">{t("deactivated")}</Badge>
                ) : person.is_admin ? (
                  <Badge tone="warning">{t("admin.badge")}</Badge>
                ) : (
                  t("toggleCount", { count: person.staff_permissions.length })
                )}
              </Td>
              <Td>{person.last_sign_in_at ? date.format(new Date(person.last_sign_in_at)) : t("never")}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
      <section aria-labelledby="invite" className="flex flex-col gap-4">
        <Heading level={2} size="xl" id="invite">
          {t("invite.title")}
        </Heading>
        <InviteForm />
      </section>
    </PortalPage>
  );
}
