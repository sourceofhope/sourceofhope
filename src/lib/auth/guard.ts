import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db/client";
import { env } from "@/lib/env.server";
import { checkPermission, PermissionError, type PermissionKey, type Requirement, type StaffMember } from "@/lib/permissions";
import { authClient } from "./supabase-session";

export type StaffSession = { staff: StaffMember & { name: string; email: string } };

/**
 * The signed-in staff member, or null. Checked on every request: a user
 * deactivated in People & Access is refused on their next click, even
 * though their auth token hasn't expired yet. Cached per request.
 */
export const getStaffSession = cache(async (): Promise<StaffSession | null> => {
  // Read the request first, so every page behind this guard renders per
  // request. Returning early before any request API would let Next
  // prerender the page at build time, as a redirect to sign-in.
  await cookies();
  // No Supabase configured (CI, a local build without the stack): nobody is signed in.
  const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY } = env();
  if (!NEXT_PUBLIC_SUPABASE_URL || !NEXT_PUBLIC_SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) return null;
  const auth = await authClient();
  // getUser() validates the token with Supabase Auth; never trust getSession() alone.
  const { data: userData } = await auth.auth.getUser();
  const user = userData.user;
  if (!user) return null;

  const { data: row } = await db()
    .from("staff_users")
    .select("id, email, name, active, is_admin, staff_permissions!staff_permissions_staff_id_fkey (permission_key)")
    .eq("auth_user_id", user.id)
    .maybeSingle();
  if (!row) return null;

  return {
    staff: {
      id: row.id,
      email: row.email,
      name: row.name,
      active: row.active,
      isAdmin: row.is_admin,
      permissions: row.staff_permissions.map((p) => p.permission_key as PermissionKey),
    },
  };
});

/**
 * The guard every server action, route handler and job that touches private
 * data calls first (02 §7). Throws PermissionError (401/403) when denied.
 */
export async function requirePermission(requirement: Requirement): Promise<StaffSession> {
  const session = await getStaffSession();
  const result = checkPermission(session?.staff ?? null, requirement);
  if (!result.ok) throw new PermissionError(result.denial);
  return session!;
}

/** For pages: send signed-out or deactivated people to sign-in instead of throwing. */
export async function requireStaffPage(): Promise<StaffSession> {
  const session = await getStaffSession();
  if (!session || !session.staff.active) redirect("/staff/sign-in");
  return session;
}

/** For pages behind a permission: redirect to sign-in, or to the portal home with a notice. */
export async function requirePermissionPage(requirement: Requirement): Promise<StaffSession> {
  const session = await requireStaffPage();
  if (checkPermission(session.staff, requirement).ok) return session;
  redirect("/staff?denied=1");
}

/** For pages any one of several toggles opens (Events: manage or publish). */
export async function requireAnyPermissionPage(requirements: readonly Requirement[]): Promise<StaffSession> {
  const session = await requireStaffPage();
  if (requirements.some((r) => checkPermission(session.staff, r).ok)) return session;
  redirect("/staff?denied=1");
}
