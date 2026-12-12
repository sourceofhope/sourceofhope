// A Staff Portal sign-in link for testing: prints it instead of emailing it.
//
//   npm run staff:link -- --email you@thesourceofhope.org
//
// Reads .env.development.local (the local stack). Only for existing, active
// staff; it never creates accounts. Refuses to run against production.
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";

const { values } = parseArgs({ options: { email: { type: "string" } } });
const email = values.email?.trim().toLowerCase();
if (!email) {
  console.error("Usage: npm run staff:link -- --email you@example.org");
  process.exit(1);
}

for (const key of ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_SITE_URL"]) {
  if (!process.env[key]) {
    console.error(`Missing ${key}`);
    process.exit(1);
  }
}
if (process.env.VERCEL_ENV === "production" || /(^|\.)thesourceofhope\.org$/.test(new URL(process.env.NEXT_PUBLIC_SITE_URL).hostname)) {
  console.error("Refusing: this prints a link that signs someone in, so it's for local and staging only.");
  process.exit(1);
}

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data: staff } = await db.from("staff_users").select("id, name").eq("email", email).eq("active", true).maybeSingle();
if (!staff) {
  console.error(`No active staff member with ${email}. Create the first admin with scripts/bootstrap-admin.mjs, or invite them in People & Access.`);
  process.exit(1);
}

const { data, error } = await db.auth.admin.generateLink({ type: "magiclink", email });
if (error || !data.properties?.hashed_token) {
  console.error(`Couldn't make a link: ${error?.message ?? "no token returned"}`);
  process.exit(1);
}
const url = new URL("/staff/auth/confirm", process.env.NEXT_PUBLIC_SITE_URL);
url.searchParams.set("token_hash", data.properties.hashed_token);
url.searchParams.set("type", "magiclink");
console.log(`Sign-in link for ${staff.name} (single use, expires in an hour):\n\n${url}\n`);
