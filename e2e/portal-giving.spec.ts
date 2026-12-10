import { expect, test, type Page } from "@playwright/test";
import { CRON_TEST_SECRET } from "../playwright.config";
import { axeViolations } from "./a11y";
import { adminDb, createStaff, hasDatabase, signInAs } from "./staff-session";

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

async function seedInquiry() {
  const db = adminDb();
  const tag = Math.random().toString(36).slice(2, 8);
  const { data: person } = await db.from("people").insert({ first_name: "Ida", last_name: `Asker-${tag}`, email: `ida-${tag}@example.org`, phone: "214-555-0199" }).select("id").single();
  const { data: inquiry, error } = await db
    .from("inquiries")
    .insert({
      type: "business_sponsor",
      person_id: person!.id,
      preferred_contact: "phone",
      message: "We'd like to sponsor the spring food drive.",
      business_name: `Bakery ${tag}`,
      tier_key: "community-partner",
      logo_listing_consent: true,
      utm_source: "facebook",
      utm_medium: "post",
      landing_path: "/",
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return { tag, id: inquiry!.id as string, name: `Ida Asker-${tag}` };
}

test.describe("inquiries queue (7.2)", () => {
  test("an inquiry gets an owner, a status and notes; each change is audited, and closing takes it off the open list", async ({ page }) => {
    const inquiry = await seedInquiry();
    const owner = await createStaff({ permissions: ["inquiries.manage"], name: `Owner ${inquiry.tag}` });
    const me = await signInAs(page, { permissions: ["inquiries.manage"] });
    await nav(page).getByRole("link", { name: "Inquiries" }).click();
    const row = page.getByRole("row").filter({ hasText: inquiry.name });
    await expect(row).toContainText("Community Sponsor");
    await expect(row).toContainText("Community partner level");
    await expect(row).toContainText("New");
    await expect(row).toContainText("Prefers a call");
    expect(await axeViolations(page)).toEqual([]);

    await row.getByRole("link", { name: inquiry.name }).click();
    await expect(page.getByRole("heading", { level: 1, name: inquiry.name })).toBeVisible();
    await expect(page.getByText("We'd like to sponsor the spring food drive.")).toBeVisible();
    await expect(page.getByRole("link", { name: "214-555-0199" })).toHaveAttribute("href", "tel:2145550199");
    await expect(page.getByText("How they found us: facebook · post")).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);

    // Giving it an owner assigns it.
    await page.getByRole("combobox", { name: "Owner" }).click();
    await page.getByRole("option", { name: owner.name }).click();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.locator('[data-slot="toast"]').filter({ hasText: "Saved." })).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Status" })).toHaveText(/Assigned/);
    const db = adminDb();
    const { data: assigned } = await db.from("audit_log").select("before, after").eq("action", "inquiry.update").eq("target_id", inquiry.id).single();
    expect(assigned).toEqual({ before: { status: "new", ownerId: null }, after: { status: "assigned", ownerId: owner.id } });

    // A note, kept with its author.
    await page.getByRole("textbox", { name: "Add a note" }).fill("Called; sending the sponsor packet.");
    await page.getByRole("button", { name: "Add note" }).click();
    await expect(page.getByText("Called; sending the sponsor packet.")).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Add a note" })).toHaveValue("");
    const { data: noted } = await db.from("audit_log").select("after").eq("action", "inquiry.note").eq("target_id", inquiry.id).single();
    expect(noted?.after).toMatchObject({ noteId: expect.any(String) });
    expect(JSON.stringify(noted?.after)).not.toContain("sponsor packet");

    // Closing records when, and the open list no longer shows it.
    await page.getByRole("combobox", { name: "Status" }).click();
    await page.getByRole("option", { name: "Closed" }).click();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText(/^Closed [A-Z][a-z]{2} \d/)).toBeVisible();
    const { data: closed } = await db.from("inquiries").select("status, closed_at").eq("id", inquiry.id).single();
    expect(closed?.status).toBe("closed");
    expect(closed?.closed_at).toBeTruthy();
    const { count } = await db.from("audit_log").select("id", { count: "exact", head: true }).eq("action", "inquiry.update").eq("target_id", inquiry.id).eq("actor_staff_id", me.id);
    expect(count).toBe(2);

    await page.goto("/staff/inquiries");
    await expect(page.getByRole("row").filter({ hasText: inquiry.name })).toHaveCount(0);
    await page.goto("/staff/inquiries?status=closed");
    await expect(page.getByRole("row").filter({ hasText: inquiry.name })).toContainText("Closed");
  });

  test("without inquiries.manage there is no queue or inquiry", async ({ page }) => {
    const inquiry = await seedInquiry();
    await signInAs(page, { permissions: ["giving.view"] });
    await expect(nav(page).getByRole("link", { name: "Inquiries" })).toHaveCount(0);
    for (const path of ["/staff/inquiries", `/staff/inquiries/${inquiry.id}`]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/staff\?denied=1$/);
    }
  });
});

/** A paid store order with two lines and a shipping address. */
async function seedOrder(status = "paid") {
  const db = adminDb();
  const tag = Math.random().toString(36).slice(2, 8);
  const { data: order, error } = await db
    .from("store_orders")
    .insert({
      provider: "stripe",
      provider_ref: `pi_${tag}`,
      payment_ref: `pi_${tag}`,
      status,
      contact_name: `Sam Shopper-${tag}`,
      contact_email: `sam-${tag}@example.org`,
      shipping_line1: "1 Main St",
      shipping_city: "Dallas",
      shipping_state: "TX",
      shipping_postal_code: "75201",
      shipping_country: "US",
      shipping_method: "Standard",
      subtotal_cents: 5_000,
      shipping_cents: 800,
      tax_cents: 413,
      fee_cents: 0,
      total_cents: 6_213,
      paid_at: status === "paid" ? new Date().toISOString() : null,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  await db.from("store_order_items").insert([
    { order_id: order!.id, product_id: "tee", title: "Hope T-shirt", size: "M", quantity: 2, unit_price_cents: 2_000 },
    { order_id: order!.id, product_id: "mug", title: "Hope mug", size: null, quantity: 1, unit_price_cents: 1_000 },
  ]);
  return { id: order!.id as string, tag, number: order!.id.replace(/-/g, "").slice(0, 8).toUpperCase(), name: `Sam Shopper-${tag}` };
}

test.describe("store orders (7.3)", () => {
  test("a paid order is packed and shipped, each step audited; fulfilled orders leave the to-do list", async ({ page }) => {
    const order = await seedOrder();
    const me = await signInAs(page, { permissions: ["store.manage"], name: `Packer ${Math.random().toString(36).slice(2, 6)}` });
    await nav(page).getByRole("link", { name: "Store orders" }).click();
    const row = page.getByRole("row").filter({ hasText: order.name });
    await expect(row).toContainText("3 items");
    await expect(row).toContainText("$62.13");
    await expect(row).toContainText("Paid");
    expect(await axeViolations(page)).toEqual([]);

    await row.getByRole("link", { name: order.number }).click();
    await expect(page.getByRole("heading", { level: 1, name: `Order ${order.number}` })).toBeVisible();
    await expect(page.locator("address")).toContainText("Dallas, TX 75201");
    const items = page.getByRole("table", { name: `Items in order ${order.number}` });
    await expect(items.getByRole("row").filter({ hasText: "Hope T-shirt" })).toContainText("$40.00");
    await expect(page.getByRole("link", { name: /^Stripe/ })).toHaveAttribute("href", new RegExp(`/payments/pi_${order.tag}$`));
    expect(await axeViolations(page)).toEqual([]);

    await page.getByRole("button", { name: "Mark processing" }).click();
    await expect(page.locator('[data-slot="toast"]').filter({ hasText: `Order ${order.number} is processing.` })).toBeVisible();
    await page.getByRole("button", { name: "Mark fulfilled" }).click();
    await expect(page.getByText(new RegExp(`^Fulfilled .* by ${me.name}$`))).toBeVisible();
    await expect(page.getByRole("button", { name: "Back to processing" })).toBeVisible();

    const db = adminDb();
    const { data: trail } = await db.from("audit_log").select("before, after").eq("action", "store_order.status").eq("target_id", order.id).order("at");
    expect(trail).toEqual([
      { before: { status: "paid" }, after: { status: "processing" } },
      { before: { status: "processing" }, after: { status: "fulfilled" } },
    ]);
    await page.goto("/staff/store");
    await expect(page.getByRole("row").filter({ hasText: order.name })).toHaveCount(0);
  });

  test("canceling asks first, names the order and says it doesn't refund", async ({ page }) => {
    const order = await seedOrder();
    await signInAs(page, { permissions: ["store.manage"] });
    await page.goto(`/staff/store/${order.id}`);
    await page.getByRole("button", { name: "Cancel order" }).click();
    const dialog = page.getByRole("dialog", { name: `Cancel order ${order.number}?` });
    await expect(dialog).toContainText("Canceling doesn't refund the customer.");
    await dialog.getByRole("textbox", { name: /Why/ }).fill("Customer asked by phone.");
    await dialog.getByRole("button", { name: `Cancel order ${order.number}` }).click();
    await expect(page.locator('[data-slot="toast"]').filter({ hasText: `Order ${order.number} is canceled.` })).toBeVisible();
    await expect(page.getByText("Staff note: Customer asked by phone.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Cancel order" })).toHaveCount(0);
    const { data: entry } = await adminDb().from("audit_log").select("after").eq("action", "store_order.status").eq("target_id", order.id).single();
    expect(entry?.after).toEqual({ status: "canceled", note: true });
  });

  test("without store.manage there are no orders to see", async ({ page }) => {
    const order = await seedOrder();
    await signInAs(page, { permissions: ["giving.view", "inquiries.manage"] });
    await expect(nav(page).getByRole("link", { name: "Store orders" })).toHaveCount(0);
    for (const path of ["/staff/store", `/staff/store/${order.id}`]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/staff\?denied=1$/);
    }
  });
});

/** A past event with a 2-hour and a 90-minute shift: two people checked in (3.5 h and 2 h), one no-show. */
async function seedReportEvent() {
  const db = adminDb();
  const tag = Math.random().toString(36).slice(2, 8);
  const day = Date.now() - 2 * 86_400_000;
  const at = (hour: number) => new Date(day + hour * 3_600_000).toISOString();
  const { data: event, error } = await db
    .from("events")
    .insert({ slug: `report-${tag}`, status: "archived", ownership: "tsoh", program_key: "servingHope", starts_at: at(0), ends_at: at(4), venue_name: "Hall", address: "1 Main St", open_to_public: false, published_at: at(0) })
    .select("id")
    .single();
  if (error || !event) throw new Error(`event: ${error?.message}`);
  await db.from("event_texts").insert({ event_id: event.id, locale: "en", title: `Report ${tag}` });
  const { data: shifts } = await db
    .from("event_shifts")
    .insert([
      { event_id: event.id, label: "Morning", starts_at: at(0), ends_at: at(2), capacity: 10 },
      { event_id: event.id, label: "Midday", starts_at: at(2), ends_at: at(3.5), capacity: 10 },
    ])
    .select("id, label");
  const morning = shifts!.find((s) => s.label === "Morning")!.id;
  const midday = shifts!.find((s) => s.label === "Midday")!.id;
  const { data: people } = await db.from("people").insert(["Ann", "Bo", "Cy"].map((first) => ({ first_name: first, last_name: `R-${tag}` }))).select("id, first_name");
  const id = (first: string) => people!.find((p) => p.first_name === first)!.id;
  const { data: party } = await db.from("volunteer_parties").insert({ event_id: event.id, registrant_person_id: id("Ann") }).select("id").single();
  const { data: regs } = await db
    .from("volunteer_registrations")
    .insert([
      { party_id: party!.id, event_id: event.id, person_id: id("Ann"), status: "checked_in" },
      { party_id: party!.id, event_id: event.id, person_id: id("Bo"), status: "checked_in" },
      { party_id: party!.id, event_id: event.id, person_id: id("Cy"), status: "no_show" },
    ])
    .select("id, person_id");
  const reg = (first: string) => regs!.find((r) => r.person_id === id(first))!.id;
  await db.from("registration_shifts").insert([
    { registration_id: reg("Ann"), shift_id: morning, event_id: event.id },
    { registration_id: reg("Ann"), shift_id: midday, event_id: event.id },
    { registration_id: reg("Bo"), shift_id: morning, event_id: event.id },
    { registration_id: reg("Cy"), shift_id: morning, event_id: event.id },
  ]);
  return { tag, title: `Report ${tag}` };
}

test.describe("reports (7.4)", () => {
  test("events and volunteer hours for everyone with the toggle; giving only with giving.view; downloads are audited", async ({ page }) => {
    const event = await seedReportEvent();
    const me = await signInAs(page, { permissions: ["reports.view"] });
    await nav(page).getByRole("link", { name: "Reports" }).click();
    const row = page.getByRole("row").filter({ hasText: event.title });
    // Signed up, checked in, no-shows, cancelled, removed, hours.
    await expect(row.getByRole("cell")).toHaveText([event.title, /\w{3} \d+, \d{4}/, "3", "2", "1", "0", "0", "5.5"]);
    await expect(page.getByRole("heading", { name: "Giving by designation" })).toHaveCount(0);
    expect(await axeViolations(page)).toEqual([]);

    const downloading = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download CSV (Events and volunteer hours)" }).click();
    const file = await downloading;
    expect(file.suggestedFilename()).toMatch(/^events-30d-\d{4}-\d{2}-\d{2}\.csv$/);
    let text = "";
    for await (const chunk of await file.createReadStream()) text += chunk;
    // The date has a comma, so it's quoted.
    expect(text).toMatch(new RegExp(`${event.title},"[^"]+",3,2,1,0,0,5\\.5\\r\\n`));
    const { data: audited } = await adminDb().from("audit_log").select("after").eq("action", "report.export").eq("actor_staff_id", me.id).single();
    expect(audited?.after).toEqual({ report: "events", period: "30d" });
    // Giving files need giving.view too.
    expect((await page.request.get("/staff/reports/export?report=campaign&period=30d")).status()).toBe(403);
  });

  test("giving by designation and campaign, from paid payments only", async ({ page }) => {
    const tag = Math.random().toString(36).slice(2, 8);
    const campaign = `spring_${tag}`;
    const base = { provider: "stripe", kind: "gift", designation: "general", utm_campaign: campaign, fee_covered_cents: 0, refunded_cents: 0, failed_at: null, status: "succeeded" };
    await adminDb().from("payments").insert([
      { ...base, provider_ref: `pi_${tag}_1`, amount_cents: 10_000 },
      { ...base, provider_ref: `pi_${tag}_2`, amount_cents: 5_000, status: "partially_refunded", refunded_cents: 1_000 },
      { ...base, provider_ref: `pi_${tag}_3`, amount_cents: 9_900, status: "failed" },
    ]);
    await signInAs(page, { permissions: ["reports.view", "giving.view"] });
    await page.goto("/staff/reports");
    const row = page.getByRole("table", { name: /Giving by campaign/ }).getByRole("row").filter({ hasText: campaign });
    await expect(row.getByRole("cell")).toHaveText([campaign, "2", "$150.00", "$10.00", "$140.00"]);
    await expect(page.getByRole("table", { name: /Giving by designation/ }).getByRole("row").filter({ hasText: "Where it's needed most" })).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);

    const response = await page.request.get("/staff/reports/export?report=campaign&period=30d");
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect(await response.text()).toContain(`${campaign},2,150.00,10.00,140.00`);
  });

  test("without reports.view there are no reports or files", async ({ page, request }) => {
    await signInAs(page, { permissions: ["giving.view"] });
    await expect(nav(page).getByRole("link", { name: "Reports" })).toHaveCount(0);
    await page.goto("/staff/reports");
    await expect(page).toHaveURL(/\/staff\?denied=1$/);
    expect((await page.request.get("/staff/reports/export?report=events&period=30d")).status()).toBe(403);
    expect((await request.get("/staff/reports/export?report=events&period=30d")).status()).toBe(401);
  });
});

test.describe("payment differences (7.5)", () => {
  /**
   * Open differences as the daily reconcile-payments job records them. The
   * record ids aren't in any table, so a daily run in a parallel test never
   * re-checks (and resolves) them, and they're dated a day ahead so its own
   * rows don't push them off the newest 20.
   */
  async function seedDrift() {
    const tag = Math.random().toString(36).slice(2, 8);
    const ids = { payment: crypto.randomUUID(), subscription: crypto.randomUUID(), order: crypto.randomUUID() };
    const seen = new Date(Date.now() + 86_400_000).toISOString();
    const base = { provider: "stripe", first_seen_at: seen, last_seen_at: seen };
    const { error } = await adminDb()
      .from("payment_drift")
      .insert([
        { ...base, source: "payment", record_id: ids.payment, provider_ref: `pi_${tag}`, field: "status", ours: "succeeded", theirs: "refunded" },
        { ...base, source: "payment", record_id: ids.payment, provider_ref: `pi_${tag}`, field: "refunded", ours: "0", theirs: "10300" },
        { ...base, source: "subscription", record_id: ids.subscription, provider_ref: `sub_${tag}`, field: "status", ours: "past_due", theirs: "active" },
        { ...base, source: "store_order", record_id: ids.order, provider_ref: `pi_${tag}o`, field: "missing", ours: "paid", theirs: "missing" },
      ]);
    if (error) throw new Error(error.message);
    return { tag, ...ids };
  }

  const driftTable = (page: Page) => page.getByRole("table", { name: "Open differences between our records and Stripe or PayPal" });
  const rowWith = (page: Page, selector: string) => driftTable(page).getByRole("row").filter({ has: page.locator(selector) });

  test("the Overview lists open differences from Stripe and PayPal, each with its record", async ({ page }) => {
    const seed = await seedDrift();
    await signInAs(page, { permissions: ["giving.view"] });
    await page.goto("/staff");
    await expect(page.getByRole("region", { name: "Needs attention" })).toContainText("Payment differences");

    const payment = rowWith(page, `a[href$="/payments/pi_${seed.tag}"]`);
    await expect(payment).toHaveCount(2);
    await expect(payment.filter({ hasText: "Succeeded" }).getByRole("cell")).toHaveText([/^Payment/, "Status", "Succeeded", "Refunded", /\d{4}$/]);
    await expect(payment.filter({ hasText: "$103.00" }).getByRole("cell")).toHaveText([/^Payment/, "Refunded", "$0.00", "$103.00", /\d{4}$/]);

    const subscription = rowWith(page, `a[href="/staff/giving/monthly/${seed.subscription}"]`);
    await expect(subscription.getByRole("cell")).toHaveText([/^Monthly or sponsor/, "Status", "Past due", "Active", /\d{4}$/]);
    await expect(subscription.getByRole("link", { name: /^Stripe/ })).toHaveAttribute("href", new RegExp(`/subscriptions/sub_${seed.tag}$`));

    // Store orders are for store.manage, not giving.view.
    await expect(page.locator(`a[href="/staff/store/${seed.order}"]`)).toHaveCount(0);
    expect(await axeViolations(page)).toEqual([]);
  });

  test("store staff see store order differences only; staff without either see none", async ({ page, browser }) => {
    const seed = await seedDrift();
    await signInAs(page, { permissions: ["store.manage"] });
    await page.goto("/staff");
    const order = rowWith(page, `a[href="/staff/store/${seed.order}"]`);
    await expect(order.getByRole("cell")).toHaveText([/^Store order/, "Not found", "Paid", "Not found", /\d{4}$/]);
    await expect(page.locator(`a[href$="/payments/pi_${seed.tag}"]`)).toHaveCount(0);
    await expect(page.locator(`a[href="/staff/giving/monthly/${seed.subscription}"]`)).toHaveCount(0);

    const other = await browser.newPage();
    await signInAs(other, { permissions: ["events.manage"] });
    await other.goto("/staff");
    await expect(other.getByText("Payment differences")).toHaveCount(0);
    await other.close();
  });

  test("the job runs on its own URL with the cron secret, and records its run", async ({ request }) => {
    test.setTimeout(60_000);
    expect((await request.get("/api/jobs/reconcile-payments")).status()).toBe(401);
    const run = await request.get("/api/jobs/reconcile-payments", { headers: { authorization: `Bearer ${CRON_TEST_SECRET}` } });
    expect(run.status()).toBe(200);
    expect(((await run.json()) as { ok: boolean }).ok).toBe(true);
    const { data: last } = await adminDb().from("job_runs").select("status").eq("job", "reconcile-payments").order("started_at", { ascending: false }).limit(1).single();
    expect(last?.status).toBe("succeeded");
  });
});
