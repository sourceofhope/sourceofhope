import { expect, test } from "@playwright/test";
import { axeViolations } from "./a11y";
import { CRON_TEST_SECRET } from "../playwright.config";
import { createHash } from "node:crypto";
import { checkInCode } from "../src/lib/volunteer/checkin-code";
import { adminDb, createStaff, hasDatabase, serviceRoleKey, signInAs } from "./staff-session";

/*
 * Phase 5: the Staff Portal. Signs in real staff accounts on the local
 * Supabase stack with exactly the toggles each test needs.
 */

test.beforeEach(({}, testInfo) => {
  test.skip(!hasDatabase(), "Needs the local Supabase stack");
  test.skip(testInfo.project.name !== "desktop", "Portal flows run once, on desktop");
});

const nav = (page: import("@playwright/test").Page) => page.getByRole("navigation", { name: "Staff Portal" });
const toastSaying = (page: import("@playwright/test").Page, text: string) => page.locator('[data-slot="toast"]').filter({ hasText: text });

test.describe("shell and home (5.1)", () => {
  test("a new staff member has no sections yet and is told so; no WCAG A/AA violations", async ({ page }) => {
    await signInAs(page, { name: "New Person" });
    await expect(page).toHaveURL(/\/staff$/);
    await expect(page.getByRole("heading", { level: 1, name: "Hello, New Person" })).toBeVisible();
    await expect(nav(page).getByRole("link")).toHaveCount(0);
    await expect(page.getByText("Nothing here yet.")).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);
  });

  test("hidden sections are also refused on the server", async ({ page, request }) => {
    await signInAs(page);
    await page.goto("/staff/people");
    await expect(page).toHaveURL(/\/staff\?denied=1$/);
    await expect(page.getByText("You don't have access to that page.")).toBeVisible();
    // Signed out entirely: straight to sign-in.
    const anonymous = await request.get("/staff/people", { maxRedirects: 0 });
    expect(anonymous.status()).toBe(307);
    expect(anonymous.headers()["location"]).toContain("/staff/sign-in");
  });

  // The permission-denial coverage (slice 8.1): every protected page and
  // file, opened by staff with no toggles, is refused on the server.
  test("every protected page, file and upload refuses staff without its toggle", async ({ page }) => {
    test.setTimeout(120_000);
    await signInAs(page);
    const id = "00000000-0000-4000-8000-000000000000";
    const pages = [
      "/staff/events",
      "/staff/events/new",
      `/staff/events/${id}`,
      `/staff/events/${id}/attendees`,
      `/staff/events/${id}/check-in`,
      `/staff/events/${id}/print`,
      `/staff/events/${id}/closeout`,
      `/staff/events/${id}/links`,
      "/staff/inquiries",
      `/staff/inquiries/${id}`,
      "/staff/store",
      `/staff/store/${id}`,
      "/staff/people",
      `/staff/people/${id}`,
      "/staff/toolbox",
      "/staff/toolbox/scanner",
      "/staff/toolbox/links",
      "/staff/toolbox/giving",
    ];
    for (const path of pages) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/staff\?denied=1$/);
    }
    expect((await page.request.get("/staff/toolbox/giving/export?report=campaign&period=30d")).status()).toBe(403);
    expect((await page.request.get(`/staff/events/export?kind=report&id=${id}`)).status()).toBe(403);
    expect((await page.request.get(`/staff/events/export?kind=attendees&id=${id}`)).status()).toBe(403);
    expect((await page.request.get(`/staff/exports/${id}`)).status()).toBe(403);
    expect((await page.request.post("/api/staff/events/image", { multipart: { file: { name: "a.png", mimeType: "image/png", buffer: Buffer.from("x") } } })).status()).toBe(403);
  });

  test("event toggles land on Events, with Create event and the event list", async ({ page }) => {
    await signInAs(page, { permissions: ["events.manage", "events.publish"] });
    await expect(page).toHaveURL(/\/staff\/events$/);
    await expect(nav(page).getByRole("link")).toHaveText(["Events", "Toolbox"]);
    await expect(page.getByRole("link", { name: "Create event" })).toBeVisible();
    await expect(page.getByRole("table").getByText("Serving Hope meal service").first()).toBeVisible();
  });
});

test.describe("people & access (5.2)", () => {
  test("people.manage lands on People & Access; no WCAG A/AA violations", async ({ page }) => {
    await signInAs(page, { permissions: ["people.manage"] });
    await expect(page).toHaveURL(/\/staff\/people$/);
    await expect(page.getByRole("heading", { level: 1, name: "People & Access" })).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);
  });

  test("a toggle saves at once and is audited; deactivating asks first, names the person and is audited", async ({ page }) => {
    const target = await createStaff({ name: "Toggle Target" });
    const manager = await signInAs(page, { permissions: ["people.manage"], name: "People Manager" });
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

    // No audit page, but every change is still recorded.
    const { data: trail } = await adminDb().from("audit_log").select("action, after").eq("target_id", target.id).eq("actor_staff_id", manager.id).order("at");
    expect(trail?.map((e) => e.action)).toEqual(["staff.permissions.set", "staff.deactivate"]);
    expect(trail?.[0].after).toEqual({ permissions: ["events.manage"] });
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

test.describe("agreement library (design review 2026-12-12)", () => {
  test("staff add an agreement from a DocuSign template; the event editor offers it, audited", async ({ page }) => {
    const tag = Math.random().toString(36).slice(2, 7);
    const name = `Food Share partner agreement ${tag}`;
    const me = await signInAs(page, { permissions: ["agreements.manage", "events.manage"] });
    await page.goto("/staff/toolbox");
    await page.getByRole("link", { name: "Agreements" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Volunteer agreement" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Serving Hope addendum" })).toBeVisible();
    // No DocuSign account in e2e: the template's ID is typed in.
    await expect(page.getByText("DocuSign isn't connected here")).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);

    const add = page.getByRole("region", { name: "Add an agreement" });
    await add.getByRole("textbox", { name: "Name" }).fill(name);
    await add.getByRole("spinbutton", { name: "Valid for (months)" }).fill("6");
    await add.getByRole("textbox", { name: "DocuSign template" }).fill("abcd1234-0000-4000-8000-000000000001");
    await add.getByRole("button", { name: "Add agreement" }).click();
    await expect(toastSaying(page, `${name} was added.`)).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();

    const db = adminDb();
    const key = `food_share_partner_agreement_${tag}`;
    const { data: row } = await db.from("agreement_templates").select("id, key, valid_months, docusign_template_id, always_required, active").eq("key", key).single();
    expect(row).toMatchObject({ key, valid_months: 6, docusign_template_id: "abcd1234-0000-4000-8000-000000000001", always_required: false, active: true });
    const { data: audited } = await db.from("audit_log").select("action").eq("target_id", row!.id).eq("actor_staff_id", me.id).single();
    expect(audited?.action).toBe("agreement_template.create");

    // The editor offers it; the agreement everyone signs is a note, not a choice.
    await page.goto("/staff/events/new");
    await expect(page.getByText("Everyone signs: Volunteer agreement.")).toBeVisible();
    await expect(page.getByRole("checkbox", { name })).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "Volunteer agreement" })).toHaveCount(0);
  });
});

test.describe("event photos and program albums (design review 2026-12-12)", () => {
  test("staff clear an event's photos; the event becomes an album on its program's page, showing only cleared photos", async ({ page }) => {
    test.setTimeout(90_000);
    const db = adminDb();
    const tag = Math.random().toString(36).slice(2, 8);
    const day = new Date(Date.now() - 20 * 86_400_000);
    const { data: event } = await db
      .from("events")
      .insert({ slug: `camp-out-${tag}`, status: "archived", ownership: "tsoh", program_key: "outdoorHope", starts_at: day.toISOString(), ends_at: new Date(day.getTime() + 5 * 3_600_000).toISOString(), venue_name: "Park", address: "1 Lake Rd", open_to_public: false, published_at: day.toISOString() })
      .select("id")
      .single();
    await db.from("event_texts").insert({ event_id: event!.id, locale: "en", title: `Camp-out ${tag}` });
    await db.from("event_photos").insert([
      { event_id: event!.id, asset_id: `image-${"a".repeat(8)}${tag.replace(/[^a-f0-9]/g, "")}0-1200x800-jpg`, alt: "", position: 0, consent_cleared: false },
      { event_id: event!.id, asset_id: `image-${"b".repeat(8)}${tag.replace(/[^a-f0-9]/g, "")}0-1200x800-jpg`, alt: "", position: 1, consent_cleared: false },
    ]);

    const me = await signInAs(page, { permissions: ["events.manage"] });
    await page.goto(`/staff/events/${event!.id}/photos`);
    await expect(page.getByRole("navigation", { name: "Event sections" }).getByRole("link", { name: "Photos" })).toHaveAttribute("aria-current", "page");
    // No Sanity write token in e2e: uploads say so; clearing and describing still work.
    await expect(page.getByText("Photo uploads need the Sanity connection.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "2 photos, 0 shown publicly" })).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);
    const first = page.getByRole("listitem").filter({ has: page.getByRole("textbox", { name: "Description of Photo 1" }) });
    await first.getByRole("textbox", { name: "Description of Photo 1" }).fill("Kids around the campfire");
    await first.getByRole("checkbox", { name: /Everyone pictured agreed/ }).click();
    await first.getByRole("button", { name: "Save" }).click();
    await expect(toastSaying(page, "Photo 1 saved.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "2 photos, 1 shown publicly" })).toBeVisible();
    const { data: audited } = await db.from("audit_log").select("action").eq("target_id", event!.id).eq("actor_staff_id", me.id);
    expect(audited?.map((a) => a.action)).toContain("event.photos.update");

    // Public: the program page shows the album; the album shows only the cleared photo.
    await page.goto("/programs/outdoorHope");
    const album = page.getByRole("link", { name: `Camp-out ${tag}` });
    await expect(album).toBeVisible();
    await expect(page.getByRole("listitem").filter({ has: album })).toContainText("1 photo");
    await album.click();
    await expect(page.getByRole("heading", { level: 1, name: `Camp-out ${tag}` })).toBeVisible();
    await expect(page.getByRole("main").getByRole("img")).toHaveCount(1);
    await expect(page.getByRole("img", { name: "Kids around the campfire" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Hope for the Outdoors" })).toHaveAttribute("href", "/programs/outdoorHope");
  });
});

test.describe("links and QR codes (5.5)", () => {
  test("a generated link opens the right Hub state with the UTMs; the QR code downloads as SVG and PNG", async ({ page }) => {
    await signInAs(page, { permissions: ["events.publish"] });
    await page.goto("/staff/toolbox/links");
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
});

test.describe("volunteers & agreements (6.6)", () => {
  // The seeded "Food packing night" (supabase/seed.sql).
  const EVENT = "00000000-0000-4000-8000-000000000002";
  const SHIFT = "00000000-0000-4000-8000-000000000021";

  /**
   * A party on the seeded event, on a shift of its own copied from the first
   * seeded shift, so repeated runs never fill a shared one. Every name carries
   * a tag so tests never collide.
   */
  async function seedParty(members: { first: string; status: string; email?: string }[]) {
    const db = adminDb();
    const tag = Math.random().toString(36).slice(2, 8);
    const { data: people, error } = await db
      .from("people")
      .insert(members.map((m) => ({ first_name: m.first, last_name: `Test-${tag}`, email: m.email ?? `${m.first.toLowerCase()}-${tag}@example.org` })))
      .select("id, first_name");
    if (error || !people) throw new Error(`people: ${error?.message}`);
    const { data: party, error: partyError } = await db.from("volunteer_parties").insert({ event_id: EVENT, registrant_person_id: people[0].id }).select("id").single();
    if (partyError || !party) throw new Error(`party: ${partyError?.message}`);
    const { data: regs, error: regError } = await db
      .from("volunteer_registrations")
      .insert(people.map((p, i) => ({ party_id: party.id, event_id: EVENT, person_id: p.id, status: members[i].status })))
      .select("id, person_id");
    if (regError || !regs) throw new Error(`registrations: ${regError?.message}`);
    const { data: first } = await db.from("event_shifts").select("starts_at, ends_at").eq("id", SHIFT).single();
    const { data: shift, error: shiftError } = await db
      .from("event_shifts")
      .insert({ event_id: EVENT, label: `Shift ${tag}`, starts_at: first!.starts_at, ends_at: first!.ends_at, capacity: 10 })
      .select("id")
      .single();
    if (shiftError || !shift) throw new Error(`shift: ${shiftError?.message}`);
    await db.from("registration_shifts").insert(regs.map((r) => ({ registration_id: r.id, shift_id: shift.id, event_id: EVENT })));
    const name = (i: number) => `${members[i].first} Test-${tag}`;
    const reg = (i: number) => regs.find((r) => r.person_id === people[i].id)!.id;
    return { tag, name, reg, personId: (i: number) => people[i].id };
  }

  // A row's name starts with the person's; "With <registrant>" appears in other rows too.
  const rowName = (name: string) => new RegExp(`^${name}`);

  const roster = (page: import("@playwright/test").Page) => page.goto(`/staff/events/${EVENT}/attendees`);
  const tabs = (page: import("@playwright/test").Page) => page.getByRole("navigation", { name: "Event sections" });

  test("the roster shows names only, until the contact toggle adds email and phone; no WCAG A/AA violations", async ({ page }) => {
    const party = await seedParty([{ first: "Ava", status: "confirmed", email: "ava-contact@example.org" }]);
    await signInAs(page, { permissions: ["volunteers.manage"] });
    await expect(nav(page).getByRole("link")).toHaveText(["Events", "Toolbox"]);
    // The event's name opens its Attendees tab, the first this person can use.
    await page.getByRole("table").getByRole("link", { name: "Food packing night" }).click();
    await expect(page).toHaveURL(new RegExp(`/staff/events/${EVENT}/attendees$`));
    await expect(page.getByRole("heading", { level: 1, name: "Food packing night" })).toBeVisible();
    await expect(tabs(page).getByRole("link")).toHaveText(["Attendees", "Check-in", "Close out"]);
    await expect(tabs(page).getByRole("link", { name: "Attendees" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("row", { name: rowName(party.name(0)) })).toContainText("Confirmed");
    await expect(page.getByRole("columnheader", { name: "Contact" })).toHaveCount(0);
    await expect(page.getByText("ava-contact@example.org")).toHaveCount(0);
    expect(await axeViolations(page)).toEqual([]);

    await page.context().clearCookies();
    await signInAs(page, { permissions: ["volunteers.manage", "volunteers.contact"] });
    await roster(page);
    await expect(page.getByRole("columnheader", { name: "Contact" })).toBeVisible();
    await expect(page.getByRole("row", { name: rowName(party.name(0)) })).toContainText("ava-contact@example.org");
  });

  test("other toggles can't open it, and restore needs agreements.manage", async ({ page }) => {
    const party = await seedParty([{ first: "Bo", status: "removed_at_cutoff" }]);
    await signInAs(page, { permissions: ["events.manage"] });
    await roster(page);
    await expect(page).toHaveURL(/\/staff\?denied=1$/);

    await page.context().clearCookies();
    await signInAs(page, { permissions: ["volunteers.manage"] });
    await roster(page);
    const row = page.getByRole("row", { name: rowName(party.name(0)) });
    await expect(row).toContainText("Removed at cutoff");
    await expect(row.getByRole("button", { name: "Restore" })).toHaveCount(0);
  });

  test("a cutoff exception needs a reason, confirms the person and is audited; cancelling asks first and is audited", async ({ page }) => {
    const party = await seedParty([
      { first: "Cy", status: "confirmed" },
      { first: "Di", status: "removed_at_cutoff" },
    ]);
    const staff = await signInAs(page, { permissions: ["volunteers.manage", "agreements.manage"] });
    await roster(page);

    // Restore Di, with a reason.
    await page.getByRole("row", { name: rowName(party.name(1)) }).getByRole("button", { name: "Restore" }).click();
    const restore = page.getByRole("dialog", { name: `Restore ${party.name(1)}?` });
    await restore.getByRole("button", { name: `Restore ${party.name(1)}` }).click();
    await expect(restore.getByText("Give a reason of at least a few words.")).toBeVisible();
    await restore.getByLabel("Reason").fill("Signed the paper agreement on site");
    await restore.getByRole("button", { name: `Restore ${party.name(1)}` }).click();
    await expect(toastSaying(page, `${party.name(1)} is confirmed again.`)).toBeVisible();
    await expect(restore).toBeHidden();
    const db = adminDb();
    const { data: di } = await db.from("volunteer_registrations").select("status, exception_reason").eq("id", party.reg(1)).single();
    expect(di).toEqual({ status: "confirmed", exception_reason: "Signed the paper agreement on site" });
    const { data: history } = await db.from("registration_status_history").select("from_status, to_status, actor_kind, actor_staff_id, reason").eq("registration_id", party.reg(1));
    expect(history).toContainEqual({ from_status: "removed_at_cutoff", to_status: "confirmed", actor_kind: "staff", actor_staff_id: staff.id, reason: "Signed the paper agreement on site" });
    const { data: exception } = await db.from("audit_log").select("action, before, after").eq("target_id", party.reg(1)).eq("action", "registration.exception").single();
    expect(exception?.before).toMatchObject({ status: "removed_at_cutoff" });

    // Cancel Cy: the dialog names them; keeping changes nothing.
    await page.getByRole("row", { name: rowName(party.name(0)) }).getByRole("button", { name: "Cancel" }).click();
    const cancel = page.getByRole("dialog", { name: `Cancel ${party.name(0)}'s sign-up?` });
    await cancel.getByRole("button", { name: "Keep sign-up" }).click();
    await expect(cancel).toBeHidden();
    await page.getByRole("row", { name: rowName(party.name(0)) }).getByRole("button", { name: "Cancel" }).click();
    await cancel.getByRole("button", { name: `Cancel ${party.name(0)}` }).click();
    await expect(toastSaying(page, `${party.name(0)} was cancelled.`)).toBeVisible();
    const { data: cy } = await db.from("volunteer_registrations").select("status").eq("id", party.reg(0)).single();
    expect(cy?.status).toBe("cancelled");
    const { count } = await db.from("audit_log").select("id", { count: "exact", head: true }).eq("target_id", party.reg(0)).eq("action", "registration.cancel").eq("actor_staff_id", staff.id);
    expect(count).toBe(1);
  });

  test("a group's sign-up answers show beside whoever signed it up, and come out in the download, once per group", async ({ page }) => {
    const party = await seedParty([{ first: "Una", status: "confirmed" }, { first: "Vic", status: "confirmed" }]);
    const db = adminDb();
    const tag = party.tag;
    const { data: question } = await db.from("event_questions").insert({ event_id: EVENT, position: 99, label: `Organization ${tag}`, kind: "text" }).select("id").single();
    const { data: reg } = await db.from("volunteer_registrations").select("party_id").eq("id", party.reg(0)).single();
    await db.from("party_answers").insert({ party_id: reg!.party_id, question_id: question!.id, value: "Allen Food Bank" });
    try {
      await signInAs(page, { permissions: ["volunteers.manage", "rosters.export"] });
      await roster(page);
      await expect(page.getByRole("row", { name: rowName(party.name(0)) })).toContainText(new RegExp(`Organization ${tag}:\\s*Allen Food Bank`));
      await expect(page.getByRole("row", { name: rowName(party.name(1)) })).not.toContainText("Allen Food Bank");
      const file = await (await page.request.get(`/staff/events/export?kind=attendees&id=${EVENT}`)).text();
      expect(file.split("\r\n")[0]).toContain(`Organization ${tag}`);
      expect(file.split("\r\n").filter((line) => line.includes("Allen Food Bank"))).toHaveLength(1);
    } finally {
      // The seeded event is shared with other tests.
      await db.from("event_questions").delete().eq("id", question!.id);
    }
  });

  test("the event's Eventbrite matches merge an RSVP into the person on file, audited", async ({ page }) => {
    const db = adminDb();
    const tag = Math.random().toString(36).slice(2, 8);
    const email = `shared-${tag}@example.org`;
    const { data: onFile } = await db.from("people").insert({ first_name: "Rosa", last_name: `Diaz-${tag}`, email }).select("id").single();
    const party = await seedParty([{ first: "Rosie", status: "incomplete", email }]);
    const { data: review } = await db
      .from("intake_review")
      .insert({ source: "eventbrite_intake", external_ref: `9${tag.length}${Date.now() % 100000}`, candidate_person_ids: [onFile!.id], event_id: EVENT, person_id: party.personId(0) })
      .select("id")
      .single();

    await signInAs(page, { permissions: ["volunteers.manage"] });
    await roster(page);
    await expect(page.getByRole("heading", { level: 2, name: "Possible matches" })).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);
    await page.getByRole("button", { name: `Same person as Rosa Diaz-${tag}` }).click();
    await expect(toastSaying(page, "Merged.")).toBeVisible();

    const { data: reg } = await db.from("volunteer_registrations").select("person_id").eq("id", party.reg(0)).single();
    expect(reg?.person_id).toBe(onFile!.id);
    const { count: left } = await db.from("people").select("id", { count: "exact", head: true }).eq("id", party.personId(0));
    expect(left).toBe(0);
    const { data: entry } = await db.from("audit_log").select("action").eq("target_id", review!.id).single();
    expect(entry?.action).toBe("intake.merge");
  });
});

test.describe("event day (6.7)", () => {
  /** An event that started an hour ago, with a shift and a party of confirmed people (not public: archived). */
  async function startedEvent(people: { first: string; status?: string }[]) {
    const db = adminDb();
    const tag = Math.random().toString(36).slice(2, 8);
    const startsAt = new Date(Date.now() - 3_600_000).toISOString();
    const endsAt = new Date(Date.now() + 2 * 3_600_000).toISOString();
    const { data: event, error } = await db
      .from("events")
      .insert({ slug: `event-day-${tag}`, status: "archived", ownership: "tsoh", program_key: "servingHope", starts_at: startsAt, ends_at: endsAt, venue_name: "Hall", address: "1 Main St", open_to_public: false, published_at: startsAt })
      .select("id")
      .single();
    if (error || !event) throw new Error(`event: ${error?.message}`);
    await db.from("event_texts").insert({ event_id: event.id, locale: "en", title: `Day ${tag}` });
    const { data: shift } = await db.from("event_shifts").insert({ event_id: event.id, label: "Morning", starts_at: startsAt, ends_at: endsAt, capacity: 20 }).select("id").single();
    const { data: rows } = await db
      .from("people")
      .insert(people.map((p) => ({ first_name: p.first, last_name: `Day-${tag}`, email: `${p.first.toLowerCase()}-${tag}@example.org`, phone: "214-555-0100" })))
      .select("id, first_name");
    const { data: party } = await db.from("volunteer_parties").insert({ event_id: event.id, registrant_person_id: rows![0].id }).select("id").single();
    const { data: regs } = await db
      .from("volunteer_registrations")
      .insert(rows!.map((p, i) => ({ party_id: party!.id, event_id: event.id, person_id: p.id, status: people[i].status ?? "confirmed" })))
      .select("id, person_id");
    await db.from("registration_shifts").insert(regs!.map((r) => ({ registration_id: r.id, shift_id: shift!.id, event_id: event.id })));
    const reg = (i: number) => regs!.find((r) => r.person_id === rows![i].id)!.id;
    return { id: event.id, partyId: party!.id, title: `Day ${tag}`, name: (i: number) => `${people[i].first} Day-${tag}`, reg };
  }

  test("check-in works at 360px with 44px targets: search, counts, and five seconds to undo", async ({ page }) => {
    const event = await startedEvent([{ first: "Ana" }, { first: "Ben" }, { first: "José" }]);
    await page.setViewportSize({ width: 360, height: 740 });
    await signInAs(page, { permissions: ["volunteers.manage"] });
    await page.goto(`/staff/events/${event.id}/check-in`);
    await expect(page.getByText("0 of 3 checked in")).toBeVisible();
    for (let i = 0; i < 3; i++) {
      const box = await page.getByRole("button", { name: `Check in ${event.name(i)}` }).boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(box!.width).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    expect(await axeViolations(page)).toEqual([]);

    // Accents and case don't matter.
    await page.getByRole("searchbox", { name: "Find a volunteer" }).fill("jose");
    await expect(page.getByRole("button", { name: /^Check in / })).toHaveCount(1);
    await page.getByRole("button", { name: `Check in ${event.name(2)}` }).click();
    await expect(page.getByText("1 of 3 checked in")).toBeVisible();
    await page.getByRole("button", { name: `Undo check-in for ${event.name(2)}` }).click();
    await expect(page.getByText("0 of 3 checked in")).toBeVisible();
    const db = adminDb();
    await expect.poll(async () => (await db.from("volunteer_registrations").select("status").eq("id", event.reg(2)).single()).data?.status).toBe("confirmed");

    // Checked in for good once Undo has gone.
    await page.getByRole("button", { name: `Check in ${event.name(2)}` }).click();
    await expect(page.getByRole("button", { name: /^Undo check-in/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Undo check-in/ })).toBeHidden({ timeout: 8000 });
    await expect(page.getByText("1 of 3 checked in")).toBeVisible();
    const { data: reg } = await db.from("volunteer_registrations").select("status").eq("id", event.reg(2)).single();
    expect(reg?.status).toBe("checked_in");
    const { count } = await db.from("check_ins").select("id", { count: "exact", head: true }).eq("registration_id", event.reg(2));
    expect(count).toBe(1);
  });

  test("the printed roster follows the toggles; PDFs are stored, audited, re-checked on download and expire", async ({ page, request }) => {
    const event = await startedEvent([{ first: "Cara" }, { first: "Dev", status: "awaiting_agreement" }]);
    const db = adminDb();

    // Without rosters.export: no page, no files.
    await signInAs(page, { permissions: ["volunteers.manage"] });
    await page.goto(`/staff/events/${event.id}/print`);
    await expect(page).toHaveURL(/\/staff\?denied=1/);

    // With contact details too: the Contact column and a PDF that holds them.
    const full = await signInAs(page, { permissions: ["rosters.export", "volunteers.contact"] });
    await page.goto(`/staff/events/${event.id}/print`);
    await expect(page.getByRole("columnheader", { name: "Contact" })).toBeVisible();
    await expect(page.getByRole("row", { name: new RegExp(`^${event.name(1)}`) })).toContainText("Waiting on agreement");
    expect(await axeViolations(page)).toEqual([]);
    const downloading = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download PDF" }).click();
    const file = await downloading;
    expect(file.suggestedFilename()).toMatch(/^day-.*-roster\.pdf$/);
    const { data: saved } = await db.from("roster_exports").select("id, fields").eq("event_id", event.id).single();
    expect(saved?.fields).toEqual(["contact"]);
    const { data: exported } = await db.from("audit_log").select("after").eq("action", "roster.export").eq("actor_staff_id", full.id).single();
    expect(exported?.after).toMatchObject({ exportId: saved!.id, kind: "roster_pdf", fields: ["contact"] });

    // Names only: no Contact column, and the file with contact details is refused.
    await signInAs(page, { permissions: ["rosters.export"] });
    await page.goto(`/staff/events/${event.id}/print`);
    await expect(page.getByRole("columnheader", { name: "Name" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Contact" })).toHaveCount(0);
    expect((await page.request.get(`/staff/exports/${saved!.id}`)).status()).toBe(403);
    const ownDownload = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download PDF" }).click();
    await ownDownload;
    const { data: mine } = await db.from("roster_exports").select("id, fields").eq("event_id", event.id).eq("fields", "{}").single();
    const response = await page.request.get(`/staff/exports/${mine!.id}`);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toBe("application/pdf");
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect(new TextDecoder().decode((await response.body()).subarray(0, 5))).toBe("%PDF-");
    const { count: downloads } = await db.from("audit_log").select("id", { count: "exact", head: true }).eq("action", "roster.export.download").eq("target_id", mine!.id);
    expect(downloads).toBe(2); // the button's download and the request above
    // Signed out: nothing.
    expect((await request.get(`/staff/exports/${mine!.id}`)).status()).toBe(401);

    // After 30 days the file is gone, and the daily job deletes it.
    await db.from("roster_exports").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("event_id", event.id);
    expect((await page.request.get(`/staff/exports/${mine!.id}`)).status()).toBe(404);
    const purge = await request.get("/api/jobs/exports-purge", { headers: { authorization: `Bearer ${CRON_TEST_SECRET}` } });
    expect(purge.status()).toBe(200);
    const { count: left } = await db.from("roster_exports").select("id", { count: "exact", head: true }).eq("event_id", event.id);
    expect(left).toBe(0);
  });

  test("closeout marks whoever didn't check in as a no-show, once, audited, with a summary to download", async ({ page }) => {
    const event = await startedEvent([{ first: "Eli" }, { first: "Fay" }]);
    const staff = await signInAs(page, { permissions: ["volunteers.manage", "rosters.export"] });
    const db = adminDb();
    await db.rpc("check_in_registration", { p_registration: event.reg(0), p_staff: staff.id });

    await page.goto(`/staff/events/${event.id}/closeout`);
    await page.getByRole("button", { name: `Close out ${event.title}` }).click();
    const dialog = page.getByRole("dialog", { name: `Close out ${event.title}?` });
    await expect(dialog).toContainText("1 person who didn't check in will be marked as a no-show.");
    await dialog.getByRole("button", { name: `Close out ${event.title}` }).click();
    await expect(page.locator('[data-slot="toast"]').filter({ hasText: `${event.title} is closed out.` })).toBeVisible();
    await expect(page.getByText(/^Closed out /)).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);

    const { data: fay } = await db.from("volunteer_registrations").select("status").eq("id", event.reg(1)).single();
    expect(fay?.status).toBe("no_show");
    const { data: entry } = await db.from("audit_log").select("after").eq("action", "event.closeout").eq("target_id", event.id).single();
    expect(entry?.after).toEqual({ noShows: 1, checkedIn: 1, cancelled: 0, removedAtCutoff: 0 });

    const downloading = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download summary (CSV)" }).click();
    const csv = await (await downloading).createReadStream();
    let text = "";
    for await (const chunk of csv) text += chunk;
    expect(text).toContain("No-shows,1");
    expect(text).toContain(`${event.name(1)},${event.name(0)},No-show`);
  });

  test("a party's QR opens the group and checks in everyone ready in one tap; anyone missing an agreement is named, not checked in", async ({ page }) => {
    const event = await startedEvent([{ first: "Kim" }, { first: "Lou" }, { first: "Max", status: "awaiting_agreement" }]);
    // The app signs codes with a secret derived from the service key when LINK_SESSION_SECRET isn't set.
    const secret = createHash("sha256").update(`link-session:${serviceRoleKey()}`).digest("base64url");
    const code = checkInCode(event.partyId, secret);
    const me = await signInAs(page, { permissions: ["volunteers.manage"] });
    await page.goto(`/staff/scan#c=${code}`);
    await expect(page.getByText(event.title)).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: event.name(2) })).toContainText("Waiting on agreement");
    expect(await axeViolations(page)).toEqual([]);
    await page.getByRole("button", { name: "Check in 2 people" }).click();
    await expect(page.getByText("2 people checked in")).toBeVisible();
    await expect(page.getByText(`Not checked in: ${event.name(2)}.`)).toBeVisible();

    const db = adminDb();
    const { data: regs } = await db.from("volunteer_registrations").select("id, status").eq("party_id", event.partyId);
    expect(regs!.map((r) => r.status).sort()).toEqual(["awaiting_agreement", "checked_in", "checked_in"]);
    const { data: audited } = await db.from("audit_log").select("after").eq("action", "party.check_in").eq("actor_staff_id", me.id).single();
    expect(audited?.after).toEqual({ checkedIn: 2, notReady: 1 });

    // A forged or altered code opens nothing.
    await page.goto(`/staff/scan#c=${event.partyId}.AAAAAAAAAAAAAAAAAAAAAA`);
    await expect(page.getByText("This isn't a check-in code we recognize")).toBeVisible();
    // Staff without volunteers.manage can't use it.
    await page.context().clearCookies();
    await signInAs(page, { permissions: ["events.manage"] });
    await page.goto(`/staff/scan#c=${code}`);
    await expect(page).toHaveURL(/\/staff\?denied=1/);
  });

  test("group action: tick events, download their attendee lists in one file, audited; contact only with the toggle", async ({ page }) => {
    const first = await startedEvent([{ first: "Gus" }]);
    const second = await startedEvent([{ first: "Hal" }, { first: "Ivy", status: "awaiting_agreement" }]);
    const me = await signInAs(page, { permissions: ["rosters.export"] });
    await expect(page).toHaveURL(/\/staff\/events$/);
    const download = page.getByRole("group", { name: "Group actions" }).getByRole("button", { name: "Download attendee lists" });
    await expect(download).toBeDisabled();
    await page.getByRole("checkbox", { name: `Select ${first.title}` }).click();
    await page.getByRole("checkbox", { name: `Select ${second.title}` }).click();
    await expect(page.getByText("2 events selected")).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);

    const downloading = page.waitForEvent("download");
    await page.getByRole("group", { name: "Group actions" }).getByRole("link", { name: "Download attendee lists" }).click();
    const file = await downloading;
    expect(file.suggestedFilename()).toMatch(/^attendee-lists-\d{4}-\d{2}-\d{2}\.csv$/);
    let text = "";
    for await (const chunk of await file.createReadStream()) text += chunk;
    expect(text).toContain(`${first.title},`);
    // One Group ID per party, to match a sheet back to its group.
    expect(text).toContain(`,${second.partyId},${second.name(0)},`);
    expect(text).toContain(`,${second.partyId},${second.name(1)},`);
    expect(text).toContain(`,${second.name(1)},`);
    expect(text).toContain("Waiting on agreement");
    expect(text).not.toContain("Email");
    const { data: audited } = await adminDb().from("audit_log").select("after").eq("action", "roster.export").eq("actor_staff_id", me.id).single();
    expect(audited?.after).toMatchObject({ kind: "attendees", contact: false });
    expect((audited?.after as { events: string[] }).events.sort()).toEqual([first.id, second.id].sort());

    // With the contact toggle the same file carries email and phone.
    await page.context().clearCookies();
    await signInAs(page, { permissions: ["rosters.export", "volunteers.contact"] });
    const withContact = await page.request.get(`/staff/events/export?kind=attendees&id=${first.id}`);
    expect(withContact.status()).toBe(200);
    expect(await withContact.text()).toContain(`gus-`);
  });
});
