import { expect, test } from "@playwright/test";
import { axeViolations } from "./a11y";
import { adminDb, completeTwoStep, createStaff, hasDatabase, signInAs } from "./staff-session";

/*
 * Phase 5: the Staff Portal. Signs in real staff accounts on the local
 * Supabase stack with exactly the toggles each test needs.
 */

test.beforeEach(({}, testInfo) => {
  test.skip(!hasDatabase(), "Needs the local Supabase stack");
  test.skip(testInfo.project.name !== "desktop", "Portal flows run once, on desktop");
});

const nav = (page: import("@playwright/test").Page) => page.getByRole("navigation", { name: "Staff Portal" });

test.describe("shell and overview (5.1)", () => {
  test("a new staff member sees only the Overview and two-step sign-in; no WCAG A/AA violations", async ({ page }) => {
    await signInAs(page, { name: "New Person" });
    await expect(page.getByRole("heading", { level: 1, name: "Hello, New Person" })).toBeVisible();
    await expect(nav(page).getByRole("link")).toHaveText(["Overview", "Two-step sign-in"]);
    await expect(nav(page).getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
    expect(await axeViolations(page)).toEqual([]);
  });

  test("hidden sections are also refused on the server", async ({ page, request }) => {
    await signInAs(page);
    await page.goto("/staff/people");
    await expect(page).toHaveURL(/\/staff\?denied=1$/);
    await expect(page.getByText("You don't have access to that page.")).toBeVisible();
    // Signed out entirely: straight to sign-in.
    const anonymous = await request.get("/staff/audit", { maxRedirects: 0 });
    expect(anonymous.status()).toBe(307);
    expect(anonymous.headers()["location"]).toContain("/staff/sign-in");
  });

  test("event toggles show the events section, the counts and Create event", async ({ page }) => {
    await signInAs(page, { permissions: ["events.manage", "events.publish"] });
    await expect(nav(page).getByRole("link")).toHaveText(["Overview", "Events", "Links & QR codes", "Two-step sign-in"]);
    await expect(page.getByRole("link", { name: "Create event" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Upcoming events" })).toBeVisible();
    await expect(page.getByRole("table").getByText("Serving Hope meal service")).toBeVisible();
  });
});

test.describe("people & access (5.2)", () => {
  test("people.manage needs two-step sign-in, then returns to the page", async ({ page }) => {
    await signInAs(page, { permissions: ["people.manage"] });
    await page.goto("/staff/people");
    await expect(page).toHaveURL(/\/staff\/security\?next=%2Fstaff%2Fpeople$/);
    await completeTwoStep(page);
    await page.getByRole("link", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "People & Access" })).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);
  });

  test("a toggle saves at once and is audited; deactivating asks first, names the person and is audited", async ({ page }) => {
    const target = await createStaff({ name: "Toggle Target" });
    await signInAs(page, { permissions: ["people.manage"], name: "People Manager" });
    await completeTwoStep(page);
    await page.goto(`/staff/people/${target.id}`);
    await expect(page.getByRole("heading", { level: 1, name: "Toggle Target" })).toBeVisible();
    // Switches work once the page has hydrated.
    await page.waitForLoadState("networkidle");
    await page.getByRole("switch", { name: "Manage events" }).click();
    await expect(page.getByText("Saved.")).toBeVisible();
    await expect(page.getByRole("switch", { name: "Toggle Target is an admin" })).toBeDisabled();
    expect(await axeViolations(page)).toEqual([]);

    const { data: perms } = await adminDb().from("staff_permissions").select("permission_key").eq("staff_id", target.id);
    expect(perms?.map((p) => p.permission_key)).toEqual(["events.manage"]);

    await page.getByRole("button", { name: "Deactivate" }).click();
    const dialog = page.getByRole("dialog", { name: "Deactivate Toggle Target?" });
    await dialog.getByRole("button", { name: "Deactivate Toggle Target" }).click();
    await expect(page.getByText("This account is deactivated. The person can't sign in.")).toBeVisible();

    await page.goto("/staff/audit");
    const rows = page.getByRole("table").getByRole("row");
    await expect(rows.filter({ hasText: "staff.deactivate" }).first()).toContainText("People Manager");
    await expect(rows.filter({ hasText: "staff.permissions.set" }).first()).toContainText("events.manage");
  });
});

test.describe("events: editor and publishing (5.3, 5.4)", () => {
  test("create once, preview per platform, publish to the website, edit, and every step is audited", async ({ page }) => {
    test.setTimeout(90_000);
    const slug = `e2e-cleanup-${Date.now().toString(36)}`;
    await signInAs(page, { permissions: ["events.manage", "events.publish"], name: "Event Lead" });
    await page.goto("/staff/events/new");
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("heading", { level: 1, name: "Create event" })).toBeVisible();

    await page.getByRole("textbox", { name: "Event name" }).fill("Park cleanup");
    await page.getByRole("textbox", { name: "Web address" }).fill(slug);
    await page.getByLabel("Date").fill("2027-04-17");
    await page.getByLabel("Starts", { exact: true }).first().fill("09:00");
    await page.getByLabel("Ends", { exact: true }).first().fill("12:00");
    await page.getByRole("textbox", { name: /Place name/ }).fill("Oak Point Park");
    await page.getByRole("textbox", { name: /Short summary/ }).fill("Pick up litter and plant trees with neighbors.");

    // The preview names what each platform still needs.
    await expect(page.getByText("Website still needs:")).toBeVisible();
    await expect(page.getByText(/Guest info .* or at least one shift/)).toBeVisible();
    await page.getByRole("button", { name: "Add a shift" }).click();
    await page.getByRole("textbox", { name: "Shift name" }).fill("Morning crew");
    await expect(page.getByText("Ready for Website.")).toBeVisible();
    await page.getByRole("tab", { name: "Facebook packet" }).click();
    await expect(page.getByText("A photo everyone pictured agreed to")).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);

    await page.getByRole("button", { name: "Create event" }).click();
    await expect(page).toHaveURL(/\/staff\/events\/[0-9a-f-]{36}\?created=1$/);
    await expect(page.getByText("Event created as a draft.")).toBeVisible();
    const editUrl = page.url().split("?")[0];

    const publishing = page.getByRole("region", { name: "Publishing" }).or(page.locator("section", { has: page.getByRole("heading", { name: "Publishing" }) }));
    await expect(publishing.getByText("Not connected")).toBeVisible();
    await expect(publishing.getByRole("button", { name: "Mark as posted: Facebook (posted by hand)" })).toBeDisabled();
    await publishing.getByRole("button", { name: "Publish: Website" }).click();
    await expect(publishing.getByRole("button", { name: "Unpublish: Website" })).toBeVisible();

    // Live on the site, from the same record.
    await page.goto(`/events?event=${slug}`);
    await expect(page.getByRole("dialog").locator("#hub-title")).toHaveText("Park cleanup");
    await expect(page.getByRole("dialog").getByText("Morning crew")).toBeVisible();

    // Edit and save; the website shows the change.
    await page.goto("/staff/events");
    await expect(page.getByRole("link", { name: "Park cleanup", exact: true }).first()).toBeVisible();
    await page.goto(editUrl);
    await page.waitForLoadState("networkidle");
    await page.getByRole("textbox", { name: "Event name" }).fill("Park cleanup day");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Saved.")).toBeVisible();
    await page.goto(`/events?event=${slug}`);
    await expect(page.getByRole("dialog").locator("#hub-title")).toHaveText("Park cleanup day");

    const { data: event } = await adminDb().from("events").select("id").eq("slug", slug).single();
    const { data: log } = await adminDb().from("audit_log").select("action").eq("target_id", event!.id).order("at");
    expect(log?.map((l) => l.action)).toEqual(["event.create", "event.publish", "event.update"]);
  });

  test("a staff member who can only publish sees the panel but not the editor", async ({ page }) => {
    await signInAs(page, { permissions: ["events.publish"] });
    await page.goto("/staff/events");
    await page.getByRole("link", { name: "Serving Hope meal service" }).click();
    await expect(page.getByRole("heading", { name: "Publishing" })).toBeVisible();
    await expect(page.getByText("You can publish this event but not edit it.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save changes" })).toHaveCount(0);
  });
});

test.describe("links, QR codes and integrations (5.5, 5.6)", () => {
  test("a generated link opens the right Hub state with the UTMs; the QR code downloads as SVG and PNG", async ({ page }) => {
    await signInAs(page, { permissions: ["events.publish"] });
    await page.goto("/staff/links");
    await page.waitForLoadState("networkidle");
    await page.getByRole("radio", { name: /Give/ }).first().check();
    await page.getByRole("textbox", { name: "Campaign name" }).fill("Giving Tuesday");
    const url = await page.getByRole("textbox", { name: "Link" }).inputValue();
    expect(url).toMatch(/\/\?action=give&type=once&utm_source=print&utm_medium=flyer_qr&utm_campaign=giving_tuesday_\d{4}_\d{2}$/);
    await expect(page.getByRole("img", { name: /QR code for/ })).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);

    const [svg] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download SVG" }).click()]);
    expect(svg.suggestedFilename()).toMatch(/^tsoh-giving_tuesday_\d{4}_\d{2}-print\.svg$/);
    const [png] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download PNG" }).click()]);
    expect(png.suggestedFilename()).toMatch(/\.png$/);

    await page.getByRole("button", { name: "Save to list" }).click();
    await expect(page.getByText("Saved to the list.")).toBeVisible();

    // The link itself: the Give door opens, and the visit's UTMs are kept.
    await page.goto(new URL(url).pathname + new URL(url).search);
    await expect(page.getByRole("dialog").getByRole("radio", { name: /One-time/ })).toBeChecked();
    expect(new URL(page.url()).searchParams.get("utm_campaign")).toMatch(/^giving_tuesday_/);
  });

  test("integrations need two-step sign-in, check connections and never show a secret", async ({ page }) => {
    await signInAs(page, { permissions: ["integrations.manage"] });
    await page.goto("/staff/integrations");
    await expect(page).toHaveURL(/\/staff\/security\?next=%2Fstaff%2Fintegrations$/);
    await completeTwoStep(page);
    await page.getByRole("link", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Integrations" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Check connection: Database (Supabase)" }).click();
    await expect(page.getByText("It answered.").first()).toBeVisible();
    const text = await page.locator("main").innerText();
    expect(text).not.toMatch(/sk_(test|live)_|whsec_|eyJhbGci/);
    expect(await axeViolations(page)).toEqual([]);
  });
});
