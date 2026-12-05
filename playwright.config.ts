import { existsSync, readFileSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";
import { parse } from "dotenv";

/**
 * End-to-end and accessibility tests. They run against a production build
 * (`npm run build` first), so behavior and bundle sizes match what ships.
 */
const PORT = Number(process.env.E2E_PORT ?? 3200);

/** A test-only Connect key, so e2e can send signed DocuSign webhooks (e2e/volunteer.spec.ts). */
export const DOCUSIGN_TEST_HMAC = "e2e-docusign-connect-key";
/** A test-only cron secret, so e2e can run scheduled jobs. */
export const CRON_TEST_SECRET = "e2e-cron-secret";

/*
 * The Hub reads events from the database, so the server under test talks to
 * the local Supabase stack (`npm run db:start` locally; CI starts its own).
 * `next start` doesn't load .env.development.local, so pass its database
 * keys through when they aren't already set.
 */
const LOCAL_DB_KEYS = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"] as const;
const localDb: Record<string, string> = {};
if (existsSync(".env.development.local")) {
  const local = parse(readFileSync(".env.development.local"));
  for (const key of LOCAL_DB_KEYS) if (!process.env[key] && local[key]) localDb[key] = local[key];
}

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  // The Hub suite drives real payment iframes and a database; more workers only add contention.
  workers: 2,
  expect: { timeout: 10_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // Tests never send real email: blank any Resend key a local .env holds
    // (process env wins over .env files), so form submissions take the
    // "couldn't send" path deterministically.
    env: { ...(process.env as Record<string, string>), ...localDb, RESEND_API_KEY: "", MAILPIT_URL: "", EMAIL_FROM: "", EVENTBRITE_TOKEN: "", EVENTBRITE_ORGANIZATION_ID: "", DOCUSIGN_CONNECT_HMAC_KEY: DOCUSIGN_TEST_HMAC, CRON_SECRET: CRON_TEST_SECRET },
  },
});
