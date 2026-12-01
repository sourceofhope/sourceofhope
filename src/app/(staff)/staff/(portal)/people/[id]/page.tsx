import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PortalPage } from "@/components/layout/portal-shell";
import { Alert } from "@/components/ui/alert";
import { TextLink } from "@/components/ui/link";
import { AccessControls, DeactivateButton } from "@/features/portal/people-controls";
import { requirePermissionPage } from "@/lib/auth/guard";
import { db } from "@/lib/db/client";
import { hasPermission, type PermissionKey } from "@/lib/permissions";

export const metadata: Metadata = { title: "Access" };

/* /staff/people/:id (slice 5.2): one person's toggles, Admin and deactivation. */
export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { staff: me } = await requirePermissionPage("people.manage", `/staff/people/${id}`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const t = await getTranslations("Staff.people");
  const { data: person } = await db()
    .from("staff_users")
    .select("id, name, email, active, is_admin, staff_permissions!staff_permissions_staff_id_fkey (permission_key)")
    .eq("id", id)
    .maybeSingle();
  if (!person) notFound();

  return (
    <PortalPage
      title={person.name}
      lead={person.email}
      actions={person.active && person.id !== me.id ? <DeactivateButton staffId={person.id} name={person.name} /> : null}
    >
      <p className="m-0">
        <TextLink href="/staff/people">{t("back")}</TextLink>
      </p>
      {!person.active ? (
        <Alert tone="info">{t("deactivatedNote")}</Alert>
      ) : (
        <AccessControls
          staffId={person.id}
          name={person.name}
          granted={person.staff_permissions.map((p) => p.permission_key as PermissionKey)}
          isAdmin={person.is_admin}
          canSetAdmin={hasPermission(me, "admin")}
        />
      )}
    </PortalPage>
  );
}
