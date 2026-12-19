import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { parse } from "dotenv";

/*
 * Staff sessions for portal tests, against the local Supabase stack (CI
 * starts its own). Each call makes a fresh staff member with exactly the
 * given toggles, then signs in through the real confirm route with a
 * magic-link token from the admin API. Nothing is emailed.
 */

function dbEnv() {
  const local = existsSync(".env.development.local") ? parse(readFileSync(".env.development.local")) : {};
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? local.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? local.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? { url, key } : null;
}

export const hasDatabase = () => dbEnv() !== null;

/** The service role key the app derives its link-signing secret from (when LINK_SESSION_SECRET isn't set, as in e2e). */
export const serviceRoleKey = () => dbEnv()?.key ?? "";

let client: SupabaseClient | null = null;
export function adminDb(): SupabaseClient {
  const env = dbEnv();
  if (!env) throw new Error("No local database for staff tests (npm run db:start)");
  client ??= createClient(env.url, env.key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

export type TestStaff = { id: string; email: string; name: string };

export async function createStaff(options: { permissions?: string[]; isAdmin?: boolean; name?: string } = {}): Promise<TestStaff> {
  const db = adminDb();
  const email = `e2e-${randomBytes(5).toString("hex")}@example.org`;
  const name = options.name ?? "Test Staff";
  const { data: created, error } = await db.auth.admin.createUser({ email, email_confirm: true });
  if (error || !created.user) throw new Error(`create user: ${error?.message}`);
  const { data: row, error: rowError } = await db
    .from("staff_users")
    .insert({ auth_user_id: created.user.id, email, name, is_admin: options.isAdmin ?? false })
    .select("id")
    .single();
  if (rowError || !row) throw new Error(`create staff: ${rowError?.message}`);
  if (options.permissions?.length) {
    const { error: permError } = await db.from("staff_permissions").insert(options.permissions.map((permission_key) => ({ staff_id: row.id, permission_key })));
    if (permError) throw new Error(`grant: ${permError.message}`);
  }
  return { id: row.id, email, name };
}

/** Sign the page in as this staff member and land on their first section (or the portal home without any). */
export async function signIn(page: Page, staff: TestStaff) {
  const { data, error } = await adminDb().auth.admin.generateLink({ type: "magiclink", email: staff.email });
  if (error || !data.properties?.hashed_token) throw new Error(`link: ${error?.message}`);
  await page.goto(`/staff/auth/confirm?token_hash=${data.properties.hashed_token}&type=magiclink`);
  await page.waitForURL((url) => url.pathname.startsWith("/staff") && !/^\/staff\/(auth|sign-in)/.test(url.pathname));
}

export async function signInAs(page: Page, options: Parameters<typeof createStaff>[0] = {}) {
  const staff = await createStaff(options);
  await signIn(page, staff);
  return staff;
}
