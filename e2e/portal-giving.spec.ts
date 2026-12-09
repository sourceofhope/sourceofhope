import { expect, test, type Page } from "@playwright/test";
import { axeViolations } from "./a11y";
import { adminDb, hasDatabase, signInAs } from "./staff-session";

/*
 * Phase 7: giving operations in the Staff Portal. Rows are written the way
 * the Stripe and PayPal webhooks leave them (the handlers have their own
 * tests); these check what staff see, and that totals match the database.
 */

test.beforeEach(({}, testInfo) => {
  test.skip(!hasDatabase(), "Needs the local Supabase stack");
  test.skip(testInfo.project.name !== "desktop", "Portal flows run once, on desktop");
});

const nav = (page: Page) => page.getByRole("navigation", { name: "Staff Portal" });
const usd = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const GIVING_KINDS = ["gift", "subscription_invoice", "sponsor_invoice"];

/** A donor with a monthly gift, its payments (one recovered, one failed), and two one-time gifts. */
async function seedGiving() {
  const db = adminDb();
  const tag = Math.random().toString(36).slice(2, 8);
  const email = `gia-${tag}@example.org`;
  const { data: person } = await db.from("people").insert({ first_name: "Gia", last_name: `Giver-${tag}`, email }).select("id").single();
  const { data: sub } = await db
    .from("subscriptions")
    .insert({ provider: "stripe", provider_ref: `sub_${tag}`, provider_customer_ref: `cus_${tag}`, person_id: person!.id, kind: "monthly_gift", amount_cents: 2_500, status: "active", designation: "general" })
    .select("id")
    .single();
  // A bulk insert sends null for any key a row leaves out, so every row has them all.
  const base = { provider: "stripe", person_id: person!.id, designation: "general", fee_covered_cents: 0, refunded_cents: 0, failed_at: null, subscription_id: null };
  const { error } = await db.from("payments").insert([
    { ...base, provider_ref: `pi_${tag}_gift`, kind: "gift", amount_cents: 10_300, fee_covered_cents: 300, status: "succeeded", created_at: ago(40) },
    { ...base, provider_ref: `pi_${tag}_part`, kind: "gift", amount_cents: 5_000, status: "partially_refunded", refunded_cents: 1_500, created_at: ago(30) },
    { ...base, provider_ref: `in_${tag}_ok`, kind: "subscription_invoice", amount_cents: 2_500, status: "succeeded", failed_at: ago(15), subscription_id: sub!.id, created_at: ago(20) },
    { ...base, provider_ref: `in_${tag}_no`, kind: "subscription_invoice", amount_cents: 2_500, status: "failed", failed_at: ago(5), subscription_id: sub!.id, created_at: ago(10) },
  ]);
  if (error) throw new Error(error.message);
  return { tag, email, name: `Gia Giver-${tag}`, subscriptionId: sub!.id };
}

test.describe("giving & memberships (7.1)", () => {
  test("payments read as the providers report them, with Stripe links; totals match the database", async ({ page }) => {
    const seed = await seedGiving();
    await signInAs(page, { permissions: ["giving.view"] });
    await page.goto("/staff");
    await nav(page).getByRole("link", { name: "Giving" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Giving" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Giving" }).getByRole("link", { name: "Payments" })).toHaveAttribute("aria-current", "page");

    const rows = page.getByRole("row").filter({ hasText: seed.email });
    await expect(rows).toHaveCount(4);
    const gift = rows.filter({ hasText: "Includes $3.00 for fees" });
    await expect(gift).toContainText("$103.00");
    await expect(gift).toContainText("One-time gift");
    await expect(gift.getByRole("link", { name: /^Stripe/ })).toHaveAttribute("href", new RegExp(`^https://dashboard\\.stripe\\.com(/test)?/payments/pi_${seed.tag}_gift$`));
    await expect(rows.filter({ hasText: "Partly refunded" })).toContainText("$15.00 refunded");
    await expect(rows.filter({ hasText: "Recovered" })).toContainText("Last failed");
    await expect(rows.filter({ hasText: "Failed" }).filter({ hasNotText: "Recovered" })).toContainText("Monthly gift");
    expect(await axeViolations(page)).toEqual([]);

    // Totals for all time match what Postgres counts, whatever other tests have added meanwhile.
    await page.getByRole("combobox", { name: "Period" }).click();
    await page.getByRole("option", { name: "All time" }).click();
    await expect(page).toHaveURL(/period=all/);
    const db = adminDb();
    await expect(async () => {
      const { data } = await db.rpc("giving_summary", { p_kinds: GIVING_KINDS });
      const totals = data as { received_cents: number; refunded_cents: number; failed_count: number };
      await page.reload();
      const stats = page.getByRole("region", { name: "Totals for all time" }).getByRole("definition");
      await expect(stats).toHaveText([usd(totals.received_cents), usd(totals.refunded_cents), usd(totals.received_cents - totals.refunded_cents), String(totals.failed_count)], { timeout: 1_000 });
    }).toPass({ timeout: 15_000 });

    // Only the ones that went through after a failed try.
    await page.getByRole("combobox", { name: "Status" }).click();
    await page.getByRole("option", { name: "Paid after a failed try" }).click();
    await expect(page).toHaveURL(/status=recovered/);
    await expect(rows).toHaveCount(1);

    // The monthly gift's own page: both payments, and links to Stripe.
    await rows.getByRole("link", { name: "Monthly gift" }).click();
    await expect(page).toHaveURL(new RegExp(`/staff/giving/monthly/${seed.subscriptionId}$`));
    await expect(page.getByRole("heading", { level: 1, name: seed.name })).toBeVisible();
    const history = page.getByRole("table", { name: "Payments for this monthly gift" }).getByRole("row");
    await expect(history.filter({ hasText: "Recovered" })).toHaveCount(1);
    await expect(history.filter({ hasText: "Failed" }).filter({ hasNotText: "Recovered" })).toHaveCount(1);
    await expect(page.getByRole("link", { name: /^Subscription/ })).toHaveAttribute("href", new RegExp(`/subscriptions/sub_${seed.tag}$`));
    await expect(page.getByRole("link", { name: /^Customer/ })).toHaveAttribute("href", new RegExp(`/customers/cus_${seed.tag}$`));
    expect(await axeViolations(page)).toEqual([]);
  });

  test("monthly gifts and sponsors: what they bring in each month, who's past due, and each latest payment", async ({ page }) => {
    const seed = await seedGiving();
    const db = adminDb();
    await db.from("subscriptions").insert({ provider: "stripe", provider_ref: `sub_${seed.tag}_biz`, kind: "business_sponsor", amount_cents: 25_000, status: "past_due", business_name: `Acme ${seed.tag}`, tier_key: "community-partner" });
    await signInAs(page, { permissions: ["giving.view"] });
    await page.goto("/staff/giving/monthly");
    await expect(page.getByRole("navigation", { name: "Giving" }).getByRole("link", { name: "Monthly & sponsors" })).toHaveAttribute("aria-current", "page");

    const mine = page.getByRole("row").filter({ hasText: seed.email });
    await expect(mine).toContainText("$25.00");
    await expect(mine).toContainText("Active");
    // The latest payment is the failed retry.
    await expect(mine).toContainText("Failed ·");
    const sponsor = page.getByRole("row").filter({ hasText: `Acme ${seed.tag}` });
    await expect(sponsor).toContainText("Sponsorship");
    await expect(sponsor).toContainText("Past due");
    await expect(sponsor).toContainText("None yet");

    await expect(async () => {
      const { data } = await db.rpc("subscription_summary");
      const active = ((data ?? []) as { kind: string; status: string; monthly_cents: number }[]).find((r) => r.kind === "monthly_gift" && r.status === "active");
      await page.reload();
      await expect(page.getByRole("region", { name: "Right now" }).getByRole("definition").first()).toHaveText(usd(Number(active?.monthly_cents ?? 0)), { timeout: 1_000 });
    }).toPass({ timeout: 15_000 });

    await page.getByRole("combobox", { name: "Status" }).click();
    await page.getByRole("option", { name: "Past due" }).click();
    await expect(page).toHaveURL(/status=past_due/);
    await expect(page.getByRole("row").filter({ hasText: seed.email })).toHaveCount(0);
    await expect(sponsor).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);
  });

  test("without giving.view there is no Giving section, page or record", async ({ page, request }) => {
    const seed = await seedGiving();
    await signInAs(page, { permissions: ["volunteers.manage", "reports.view"] });
    await expect(nav(page).getByRole("link", { name: "Giving" })).toHaveCount(0);
    for (const path of ["/staff/giving", "/staff/giving/monthly", `/staff/giving/monthly/${seed.subscriptionId}`]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/staff\?denied=1$/);
    }
    const anonymous = await request.get("/staff/giving", { maxRedirects: 0 });
    expect(anonymous.status()).toBe(307);
    expect(anonymous.headers()["location"]).toContain("/staff/sign-in");
  });
});
