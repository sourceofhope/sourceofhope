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
