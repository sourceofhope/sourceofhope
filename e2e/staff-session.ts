import { createHmac, randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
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

/** Sign the page in as this staff member and land on the Overview. */
export async function signIn(page: Page, staff: TestStaff) {
  const { data, error } = await adminDb().auth.admin.generateLink({ type: "magiclink", email: staff.email });
  if (error || !data.properties?.hashed_token) throw new Error(`link: ${error?.message}`);
  await page.goto(`/staff/auth/confirm?token_hash=${data.properties.hashed_token}&type=magiclink`);
  await expect(page).toHaveURL(/\/staff$/);
}

export async function signInAs(page: Page, options: Parameters<typeof createStaff>[0] = {}) {
  const staff = await createStaff(options);
  await signIn(page, staff);
  return staff;
}

function totp(secretBase32: string, at = Date.now()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of secretBase32.replace(/=+$/, "").toUpperCase()) bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = createHmac("sha1", key).update(counter).digest();
  const o = h[h.length - 1] & 0xf;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** Set up an authenticator in /staff/security and verify, raising the session to two-step. */
export async function completeTwoStep(page: Page) {
  // Stay put if the guard already sent us here with a `next` to return to.
  if (!new URL(page.url()).pathname.startsWith("/staff/security")) await page.goto("/staff/security");
  await page.getByRole("button", { name: "Set up an authenticator app" }).click();
  const text = await page.getByText(/Enter this key instead:/).textContent();
  const secret = text!.split(":").pop()!.trim();
  await page.getByRole("textbox", { name: "6-digit code" }).fill(totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page.getByText("Two-step sign-in is on for this session.")).toBeVisible();
}
