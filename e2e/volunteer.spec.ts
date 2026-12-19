import { createHash, createHmac, randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { axeViolations } from "./a11y";
import { CRON_TEST_SECRET, DOCUSIGN_TEST_HMAC } from "../playwright.config";
import { adminDb, hasDatabase } from "./staff-session";

/*
 * Phase 6: volunteer sign-up in the Hub (6.1) and emailed-link steps (6.2),
 * on the seeded events (supabase/seed.sql). Each test signs up as different
 * people from its own client address, so rate limits and the one-sign-up-
 * per-person rule never collide between tests or runs.
 */

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(!hasDatabase(), "Needs the local Supabase stack");
  test.skip(testInfo.project.name !== "desktop", "Sign-up flows write data; they run once, on desktop");
  await page.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
});

const hub = (page: Page) => page.getByRole("dialog");
const title = (page: Page) => hub(page).locator("#hub-title");
const unique = () => randomBytes(4).toString("hex");
function randomIp() {
  return `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
}
const thisYear = new Date().getUTCFullYear();

async function shiftId(event: string, label: string) {
  const { data } = await adminDb().from("event_shifts").select("id, events!inner(slug)").eq("label", label).eq("events.slug", event).single();
  return data!.id as string;
}

test.describe("sign-up in the Hub (6.1)", () => {
  test("event → shift → people → review → done, with a minor the registrant signs for", async ({ page }) => {
    test.setTimeout(60_000);
    const tag = unique();
    await page.goto("/events?event=food-packing-night");
    await hub(page).getByRole("button", { name: "Volunteer at this event" }).click();
    await expect(title(page)).toHaveText("Choose your shifts");
    await page.waitForLoadState("networkidle");
    await hub(page).getByRole("checkbox", { name: /First shift/ }).check();
    expect(await axeViolations(page)).toEqual([]);
    await hub(page).getByRole("button", { name: "Continue" }).click();

    await expect(title(page)).toHaveText("Who's coming?");
    const you = hub(page).getByRole("group", { name: "You" });
    await you.getByRole("textbox", { name: "First name" }).fill("Rosa");
    await you.getByRole("textbox", { name: "Last name" }).fill(`Lead${tag}`);
    await you.getByRole("textbox", { name: "Email" }).fill(`rosa-${tag}@example.org`);
    await you.getByRole("textbox", { name: "Phone" }).fill("(469) 555-0101");
    await hub(page).getByRole("button", { name: "Add a person" }).click();
    const mia = hub(page).getByRole("group", { name: "Person 1" });
    await mia.getByRole("textbox", { name: "First name" }).fill("Mia");
    await mia.getByRole("textbox", { name: "Last name" }).fill(`Lead${tag}`);
    await mia.getByRole("combobox", { name: "Age" }).click();
    await page.getByRole("option", { name: "Under 18" }).click();
    await mia.getByRole("textbox", { name: "Year of birth" }).fill(String(thisYear - 9));
    // Under the event's minimum age (12): the rule says so in plain words.
    await expect(hub(page).getByText("Mia Lead" + tag + " is under 12, the youngest age for this event.")).toBeVisible();
    await mia.getByRole("textbox", { name: "Year of birth" }).fill(String(thisYear - 13));
    await expect(hub(page).getByText(/is under 18\. Tick that you're their parent or guardian/)).toBeVisible();
    await mia.getByRole("checkbox", { name: /I'm Mia's parent or guardian/ }).check();
    expect(await axeViolations(page)).toEqual([]);
    await hub(page).getByRole("button", { name: "Continue" }).click();

    await expect(title(page)).toHaveText("Review and sign up");
    await expect(hub(page).getByText("You'll sign the agreement for: You, Mia.")).toBeVisible();
    await hub(page).getByRole("button", { name: "Sign up" }).click();
    await expect(title(page)).toHaveText("You're signed up!");
    await expect(hub(page).getByText(/We'll email the agreement for Rosa Lead.*, Mia Lead/)).toBeVisible();

    const { data: regs } = await adminDb().from("volunteer_registrations").select("status, is_minor, people!volunteer_registrations_person_id_fkey!inner(last_name)").eq("people.last_name", `Lead${tag}`);
    expect(regs?.map((r) => [r.is_minor, r.status]).sort()).toEqual([
      [false, "awaiting_agreement"],
      [true, "awaiting_agreement"],
    ]);

    // Completion replaced the steps: Back leaves the Hub.
    await page.goBack();
    await expect(hub(page)).toBeHidden();
  });

  test("sign-up questions: asked once for the group, required ones checked, and the answers reach staff and the download", async ({ page }) => {
    test.setTimeout(90_000);
    const tag = unique();
    const db = adminDb();
    const startsAt = new Date(Date.now() + 14 * 86_400_000);
    const { data: event, error } = await db
      .from("events")
      .insert({ slug: `food-share-${tag}`, status: "published", ownership: "tsoh", program_key: "sharingHope", starts_at: startsAt.toISOString(), ends_at: new Date(startsAt.getTime() + 3 * 3_600_000).toISOString(), venue_name: "Hall", address: "1 Main St", open_to_public: false, published_at: new Date().toISOString() })
      .select("id")
      .single();
    if (error || !event) throw new Error(`event: ${error?.message}`);
    await db.from("event_texts").insert({ event_id: event.id, locale: "en", title: `Food Share ${tag}` });
    await db.from("event_shifts").insert({ event_id: event.id, label: "Pickup", starts_at: startsAt.toISOString(), ends_at: new Date(startsAt.getTime() + 3 * 3_600_000).toISOString(), capacity: 30 });
    // A bulk insert sends null for any key a row leaves out, so every row has them all.
    const { data: questions, error: questionError } = await db
      .from("event_questions")
      .insert([
        { event_id: event.id, position: 0, label: "Organization name", kind: "text", options: [], help: null, required: true },
        { event_id: event.id, position: 1, label: "Households served", kind: "number", options: [], help: "About how many families you serve each month.", required: false },
        { event_id: event.id, position: 2, label: "Pickup window", kind: "choice", options: ["Morning", "Afternoon"], help: null, required: true },
      ])
      .select("id, label");
    if (questionError) throw new Error(`questions: ${questionError.message}`);
    const q = (label: string) => questions!.find((x) => x.label === label)!.id;

    await page.goto(`/events?action=volunteer&event=food-share-${tag}&step=shift`);
    await hub(page).getByRole("checkbox", { name: /Pickup/ }).check();
    await hub(page).getByRole("button", { name: "Continue" }).click();
    await expect(title(page)).toHaveText("Who's coming?");
    const you = hub(page).getByRole("group", { name: "You" });
    await you.getByRole("textbox", { name: "First name" }).fill("Oli");
    await you.getByRole("textbox", { name: "Last name" }).fill(`Share${tag}`);
    await you.getByRole("textbox", { name: "Email" }).fill(`oli-${tag}@example.org`);
    await you.getByRole("textbox", { name: "Phone" }).fill("(469) 555-0103");
    const asked = hub(page).getByRole("group", { name: "A few questions from the organizers" });
    await expect(asked.getByText("About how many families you serve each month.")).toBeVisible();
    // Required answers are checked before the next step.
    await hub(page).getByRole("button", { name: "Continue" }).click();
    await expect(asked.getByText("Answer this question to continue.").first()).toBeVisible();
    await expect(title(page)).toHaveText("Who's coming?");
    await asked.getByRole("textbox", { name: "Organization name" }).fill("Plano Pantry");
    await asked.getByRole("spinbutton", { name: /Households served/ }).fill("120");
    await asked.getByRole("combobox", { name: "Pickup window" }).click();
    await page.getByRole("option", { name: "Afternoon" }).click();
    expect(await axeViolations(page)).toEqual([]);
    await hub(page).getByRole("button", { name: "Continue" }).click();

    await expect(title(page)).toHaveText("Review and sign up");
    await expect(hub(page).getByText("Plano Pantry")).toBeVisible();
    await hub(page).getByRole("button", { name: "Sign up" }).click();
    await expect(title(page)).toHaveText("You're signed up!");

    const { data: party } = await db.from("volunteer_parties").select("id, party_answers (question_id, value)").eq("event_id", event.id).single();
    expect(Object.fromEntries(party!.party_answers.map((a) => [a.question_id, a.value]))).toEqual({ [q("Organization name")]: "Plano Pantry", [q("Households served")]: "120", [q("Pickup window")]: "Afternoon" });

    // The server checks too: a required answer missing is refused.
    const refused = await page.request.post("/api/volunteer/signup", {
      headers: { "x-forwarded-for": randomIp() },
      data: {
        event: `food-share-${tag}`,
        members: [{ key: "me", firstName: "Ari", lastName: `Share${tag}`, email: `ari-${tag}@example.org`, phone: "4695550104", age: "adult", birthYear: null, isRegistrant: true, signedForByRegistrant: false, guardianEmail: "", photoConsent: false, shiftIds: [(await db.from("event_shifts").select("id").eq("event_id", event.id).single()).data!.id] }],
        answers: { [q("Pickup window")]: "Evening" },
        attribution: {},
        locale: "en",
        website: "",
      },
    });
    const body = (await refused.json()) as { ok: boolean; issues?: { code: string; questionId: string }[] };
    expect(body.ok).toBe(false);
    expect(body.issues).toEqual([
      { code: "answer_required", questionId: q("Organization name") },
      { code: "answer_invalid", questionId: q("Pickup window") },
    ]);
  });

  test("each step is checked before the next: a group bigger than a shift's room stops at Who's coming", async ({ page }) => {
    const tag = unique();
    // The browser's checks are under test: it's told First shift has one place left.
    await page.route("**/api/hub/event/food-packing-night*", async (route) => {
      const response = await route.fetch();
      const body = (await response.json()) as { event: { shifts: { label: string; spotsLeft: number }[] } };
      for (const shift of body.event.shifts) if (shift.label === "First shift") shift.spotsLeft = 1;
      await route.fulfill({ response, json: body });
    });
    await page.goto(`/events?action=volunteer&event=food-packing-night&step=shift`);
    await hub(page).getByRole("checkbox", { name: /First shift/ }).check();
    await hub(page).getByRole("button", { name: "Continue" }).click();
    await expect(title(page)).toHaveText("Who's coming?");
    // Nothing tried here yet: no errors carried over from the shift step.
    await expect(hub(page).getByText("Fill this in.")).toHaveCount(0);
    const you = hub(page).getByRole("group", { name: "You" });
    await you.getByRole("textbox", { name: "First name" }).fill("Sam");
    await you.getByRole("textbox", { name: "Last name" }).fill(`Small${tag}`);
    await you.getByRole("textbox", { name: "Email" }).fill(`sam-${tag}@example.org`);
    await you.getByRole("textbox", { name: "Phone" }).fill("(469) 555-0102");
    await hub(page).getByRole("button", { name: "Add a person" }).click();
    const other = hub(page).getByRole("group", { name: "Person 1" });
    await other.getByRole("textbox", { name: "First name" }).fill("Lee");
    await other.getByRole("textbox", { name: "Last name" }).fill(`Small${tag}`);
    await other.getByRole("textbox", { name: "Email" }).fill(`lee-${tag}@example.org`);
    await hub(page).getByRole("button", { name: "Continue" }).click();
    await expect(hub(page).getByText("First shift has room for 1 more person.", { exact: false })).toBeVisible();
    await expect(title(page)).toHaveText("Who's coming?");
    // A deep link to Review can't skip the check either.
    await page.goto(`/events?action=volunteer&event=food-packing-night&step=review`);
    await expect(title(page)).toHaveText("Who's coming?");
  });

  test("a shift is never oversold, however many sign up at once", async ({ request }) => {
    const db = adminDb();
    const { data: event } = await db.from("events").select("id, starts_at, ends_at").eq("slug", "serving-hope-meal-service").single();
    const { data: shift } = await db.from("event_shifts").insert({ event_id: event!.id, label: `Race ${unique()}`, starts_at: event!.starts_at, ends_at: event!.ends_at, capacity: 3 }).select("id").single();
    const attempts = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        request.post("/api/volunteer/signup", {
          headers: { "x-forwarded-for": randomIp() },
          data: {
            event: "serving-hope-meal-service",
            locale: "en",
            attribution: {},
            website: "",
            members: [{ key: "me", firstName: `Racer${i}`, lastName: unique(), email: `racer-${unique()}@example.org`, phone: "4695550100", age: "adult", birthYear: null, isRegistrant: true, signedForByRegistrant: false, guardianEmail: "", photoConsent: false, shiftIds: [shift!.id] }],
          },
        }),
      ),
    );
    const statuses = attempts.map((r) => r.status());
    expect(statuses.filter((s) => s === 200)).toHaveLength(3);
    expect(statuses.filter((s) => s === 409)).toHaveLength(5);
    const { data: held } = await db.rpc("shift_spots_taken", { p_event_ids: [event!.id] });
    expect(held?.find((r: { shift_id: string }) => r.shift_id === shift!.id)?.taken).toBe(3);
  });
});

/** Sign up through the API, then mint an emailed link for the party (the email itself is skipped in tests). */
async function partyWithLink(request: import("@playwright/test").APIRequestContext, purpose: "manage" | "complete", members: object[]) {
  const response = await request.post("/api/volunteer/signup", { headers: { "x-forwarded-for": randomIp() }, data: { event: "food-packing-night", locale: "en", attribution: {}, website: "", members } });
  expect(response.status()).toBe(200);
  const lastName = (members[0] as { lastName: string }).lastName;
  const { data: regs } = await adminDb().from("volunteer_registrations").select("id, party_id, people!volunteer_registrations_person_id_fkey!inner(first_name, last_name)").eq("people.last_name", lastName);
  const token = randomBytes(32).toString("base64url");
  const adult = regs!.find((r) => (r.people as unknown as { first_name: string }).first_name === "Alex");
  await adminDb()
    .from("link_tokens")
    .insert({
      purpose,
      subject_type: purpose === "manage" ? "party" : "registration",
      subject_id: purpose === "manage" ? regs![0].party_id : adult!.id,
      token_hash: createHash("sha256").update(token).digest("hex"),
      expires_at: new Date(Date.now() + 3_600_000).toISOString(),
    });
  return token;
}

test.describe("emailed links (6.2)", () => {
  test("the token stays in the fragment; manage shows the group and cascades a cancellation", async ({ page, request }) => {
    const tag = unique();
    const first = await shiftId("food-packing-night", "First shift");
    const token = await partyWithLink(request, "manage", [
      { key: "me", firstName: "Pat", lastName: `Grp${tag}`, email: `pat-${tag}@example.org`, phone: "4695550102", age: "adult", birthYear: null, isRegistrant: true, signedForByRegistrant: false, guardianEmail: "", photoConsent: true, shiftIds: [first] },
      { key: "kid", firstName: "Kim", lastName: `Grp${tag}`, email: "", phone: "", age: "minor", birthYear: thisYear - 13, isRegistrant: false, signedForByRegistrant: true, guardianEmail: "", photoConsent: true, shiftIds: [first] },
    ]);

    const seen: string[] = [];
    page.on("request", (r) => seen.push(r.url()));
    await page.goto(`/link#t=${token}`);
    await expect(title(page)).toHaveText("Your sign-up");
    expect(seen.some((url) => url.includes(token))).toBe(false);
    expect(page.url()).not.toContain(token);
    await expect(hub(page).getByRole("heading", { name: `Kim Grp${tag}` })).toBeVisible();
    // The group's check-in code (design review 2026-12-12).
    await expect(hub(page).getByRole("img", { name: "Your group's check-in QR code" }).locator("svg")).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);

    await page.waitForLoadState("networkidle");
    await hub(page).getByRole("button", { name: "Cancel Pat" }).click();
    await page.getByRole("dialog", { name: `Cancel Pat Grp${tag}'s place?` }).getByRole("button", { name: "Cancel Pat" }).click();
    await expect(hub(page).getByText(/Kim also had to be cancelled/)).toBeVisible();

    const { data: regs } = await adminDb().from("volunteer_registrations").select("status, people!volunteer_registrations_person_id_fkey!inner(last_name)").eq("people.last_name", `Grp${tag}`);
    expect(regs?.map((r) => r.status)).toEqual(["cancelled", "cancelled"]);
  });

  test("an adult added to a group confirms their details from their own link", async ({ page, request }) => {
    const tag = unique();
    const second = await shiftId("food-packing-night", "Second shift");
    const token = await partyWithLink(request, "complete", [
      { key: "me", firstName: "Lee", lastName: `Add${tag}`, email: `lee-${tag}@example.org`, phone: "4695550103", age: "adult", birthYear: null, isRegistrant: true, signedForByRegistrant: false, guardianEmail: "", photoConsent: false, shiftIds: [second] },
      { key: "alex", firstName: "Alex", lastName: `Add${tag}`, email: `alex-${tag}@example.org`, phone: "", age: "adult", birthYear: null, isRegistrant: false, signedForByRegistrant: false, guardianEmail: "", photoConsent: false, shiftIds: [second] },
    ]);
    await page.goto(`/link#t=${token}`);
    await expect(title(page)).toHaveText("Finish your sign-up");
    await page.waitForLoadState("networkidle");
    await hub(page).getByRole("button", { name: "Confirm" }).click();
    await expect(hub(page).getByText("Volunteers under 18 need a parent or guardian")).toBeVisible();
    await hub(page).getByRole("checkbox", { name: "I'm 18 or older" }).check();
    expect(await axeViolations(page)).toEqual([]);
    await hub(page).getByRole("button", { name: "Confirm" }).click();
    await expect(title(page)).toHaveText("Thanks! You're almost done");
    const { data } = await adminDb().from("volunteer_registrations").select("status, people!volunteer_registrations_person_id_fkey!inner(first_name, last_name)").eq("people.last_name", `Add${tag}`).eq("people.first_name", "Alex").single();
    expect(data?.status).toBe("awaiting_agreement");
  });

  test("an expired or missing link says so", async ({ page }) => {
    await page.goto("/link#t=not-a-real-token-but-long-enough-0000000000000000000");
    await expect(page.getByText("This link has expired")).toBeVisible();
  });
});

test.describe("agreements (6.3)", () => {
  test("a verified DocuSign Connect event completes the agreement and confirms the sign-up; a forged one is refused", async ({ request }) => {
    const tag = unique();
    const first = await shiftId("food-packing-night", "First shift");
    const signup = await request.post("/api/volunteer/signup", {
      headers: { "x-forwarded-for": randomIp() },
      data: {
        event: "food-packing-night",
        locale: "en",
        attribution: {},
        website: "",
        members: [{ key: "me", firstName: "Sam", lastName: `Sig${tag}`, email: `sam-${tag}@example.org`, phone: "4695550104", age: "adult", birthYear: null, isRegistrant: true, signedForByRegistrant: false, guardianEmail: "", photoConsent: true, shiftIds: [first] }],
      },
    });
    expect(signup.status()).toBe(200);
    const db = adminDb();
    const { data: reg } = await db.from("volunteer_registrations").select("id, person_id, status, people!volunteer_registrations_person_id_fkey!inner(last_name)").eq("people.last_name", `Sig${tag}`).single();
    expect(reg!.status).toBe("awaiting_agreement");
    // What signing would have recorded: one sent agreement per required document.
    const envelopeId = `env-${tag}`;
    await db.from("agreements").insert(
      ["general", "serving_hope_addendum"].map((type) => ({ subject_person_id: reg!.person_id, signer_person_id: reg!.person_id, type, template_id: "tpl", template_version: "tpl", envelope_id: envelopeId, status: "sent", sent_at: new Date().toISOString() })),
    );

    const body = JSON.stringify({ event: "envelope-completed", generatedDateTime: new Date().toISOString(), data: { envelopeId, envelopeSummary: { status: "completed", completedDateTime: new Date().toISOString() } } });
    const forged = await request.post("/api/webhooks/docusign", { headers: { "content-type": "application/json", "x-docusign-signature-1": "bm90LXJlYWw=" }, data: body });
    expect(forged.status()).toBe(401);

    const signature = createHmac("sha256", DOCUSIGN_TEST_HMAC).update(body).digest("base64");
    const delivered = await request.post("/api/webhooks/docusign", { headers: { "content-type": "application/json", "x-docusign-signature-1": signature }, data: body });
    expect(delivered.status()).toBe(200);
    // A repeat delivery is acknowledged and changes nothing.
    expect((await request.post("/api/webhooks/docusign", { headers: { "content-type": "application/json", "x-docusign-signature-1": signature }, data: body })).status()).toBe(200);

    const { data: agreements } = await db.from("agreements").select("status, valid_until").eq("envelope_id", envelopeId);
    expect(agreements?.every((a) => a.status === "completed" && a.valid_until)).toBe(true);
    const { data: after } = await db.from("volunteer_registrations").select("status").eq("id", reg!.id).single();
    expect(after!.status).toBe("confirmed");
  });
});

test.describe("scheduled jobs (6.4)", () => {
  test("only Vercel Cron's secret runs a job", async ({ request }) => {
    expect((await request.get("/api/jobs/cutoff")).status()).toBe(401);
    expect((await request.get("/api/jobs/cutoff", { headers: { authorization: "Bearer wrong" } })).status()).toBe(401);
    expect((await request.get("/api/jobs/nope", { headers: { authorization: `Bearer ${CRON_TEST_SECRET}` } })).status()).toBe(404);
  });

  test("at the cutoff, unsigned sign-ups are removed with the minors who depended on them, and the run is recorded", async ({ request }) => {
    const db = adminDb();
    const tag = unique();
    // A fresh event whose cutoff is still ahead, so the sign-up is accepted.
    const startsAt = new Date(Date.now() + 30 * 3_600_000);
    const { data: event } = await db
      .from("events")
      .insert({ slug: `cutoff-${tag}`, status: "published", published_at: new Date().toISOString(), starts_at: startsAt.toISOString(), ends_at: new Date(startsAt.getTime() + 3 * 3_600_000).toISOString(), accompany_under_age: 16 })
      .select("id")
      .single();
    await db.from("event_texts").insert({ event_id: event!.id, locale: "en", title: `Cutoff test ${tag}` });
    const { data: shift } = await db.from("event_shifts").insert({ event_id: event!.id, label: "Only shift", starts_at: startsAt.toISOString(), ends_at: new Date(startsAt.getTime() + 3_600_000).toISOString(), capacity: 10 }).select("id").single();
    const signup = await request.post("/api/volunteer/signup", {
      headers: { "x-forwarded-for": randomIp() },
      data: {
        event: `cutoff-${tag}`,
        locale: "en",
        attribution: {},
        website: "",
        members: [
          { key: "me", firstName: "Jo", lastName: `Cut${tag}`, email: `jo-${tag}@example.org`, phone: "4695550105", age: "adult", birthYear: null, isRegistrant: true, signedForByRegistrant: false, guardianEmail: "", photoConsent: false, shiftIds: [shift!.id] },
          { key: "kid", firstName: "Ty", lastName: `Cut${tag}`, email: "", phone: "", age: "minor", birthYear: thisYear - 12, isRegistrant: false, signedForByRegistrant: true, guardianEmail: "", photoConsent: false, shiftIds: [shift!.id] },
        ],
      },
    });
    expect(signup.status()).toBe(200);
    // Time passes: the event now starts within its 24-hour cutoff.
    await db.from("events").update({ starts_at: new Date(Date.now() + 2 * 3_600_000).toISOString(), ends_at: new Date(Date.now() + 5 * 3_600_000).toISOString() }).eq("id", event!.id);

    const run = await request.get("/api/jobs/cutoff", { headers: { authorization: `Bearer ${CRON_TEST_SECRET}` } });
    expect(run.status()).toBe(200);
    expect((await run.json()).summary.removed).toBeGreaterThanOrEqual(2);
    const { data: regs } = await db.from("volunteer_registrations").select("status").eq("event_id", event!.id);
    expect(regs?.map((r) => r.status)).toEqual(["removed_at_cutoff", "removed_at_cutoff"]);
    const { data: history } = await db.from("registration_status_history").select("to_status, actor_kind").in("to_status", ["removed_at_cutoff"]).eq("actor_kind", "system").limit(1);
    expect(history?.length).toBe(1);

    // Idempotent: a second run finds nothing to do for this event.
    const again = await request.get("/api/jobs/cutoff", { headers: { authorization: `Bearer ${CRON_TEST_SECRET}` } });
    expect(again.status()).toBe(200);
    const { data: runs } = await db.from("job_runs").select("status").eq("job", "cutoff").order("started_at", { ascending: false }).limit(2);
    expect(runs?.map((r) => r.status)).toEqual(["succeeded", "succeeded"]);
  });
});

test.describe("Eventbrite intake (6.5)", () => {
  test("an RSVP's finish link opens the normal sign-up prefilled, and finishing completes the imported group", async ({ page }) => {
    test.setTimeout(60_000);
    const db = adminDb();
    const tag = unique();
    const { data: event } = await db.from("events").select("id").eq("slug", "food-packing-night").single();
    // What the 15-minute job imports from Eventbrite: the buyer, one named guest and one unnamed ticket.
    const orderId = String(Date.now()) + String(Math.floor(Math.random() * 1000));
    const { data: imported } = await db.rpc("import_eventbrite_order", {
      p: {
        event_id: event!.id,
        order_id: orderId,
        ticket_count: 3,
        buyer: { first_name: "Rosa", last_name: `Rsvp${tag}`, email: `rosa-${tag}@example.org`, attendee_id: `${orderId}-1` },
        attendees: [{ attendee_id: `${orderId}-2`, first_name: "Tom", last_name: `Rsvp${tag}`, email: "" }],
      },
    });
    const partyId = (imported as { party_id: string }).party_id;
    const token = randomBytes(32).toString("base64url");
    await db.from("link_tokens").insert({ purpose: "finish", subject_type: "party", subject_id: partyId, token_hash: createHash("sha256").update(token).digest("hex"), expires_at: new Date(Date.now() + 3_600_000).toISOString() });

    await page.goto(`/link#t=${token}`);
    await expect(title(page)).toHaveText("Choose your shifts");
    await expect(hub(page).getByText("Your Eventbrite RSVP was for 3 people.", { exact: false })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await hub(page).getByRole("checkbox", { name: /First shift/ }).check();
    await hub(page).getByRole("button", { name: "Continue" }).click();

    await expect(title(page)).toHaveText("Who's coming?");
    const you = hub(page).getByRole("group", { name: "You" });
    await expect(you.getByRole("textbox", { name: "First name" })).toHaveValue("Rosa");
    await expect(you.getByRole("textbox", { name: "Email" })).toHaveValue(`rosa-${tag}@example.org`);
    await you.getByRole("textbox", { name: "Phone" }).fill("(469) 555-0111");
    const tom = hub(page).getByRole("group", { name: "Person 1" });
    await expect(tom.getByRole("textbox", { name: "First name" })).toHaveValue("Tom");
    await tom.getByRole("textbox", { name: "Email" }).fill(`tom-${tag}@example.org`);
    // The unnamed ticket isn't coming after all.
    await hub(page).getByRole("button", { name: "Remove Person 2" }).click();
    expect(await axeViolations(page)).toEqual([]);
    await hub(page).getByRole("button", { name: "Continue" }).click();

    await expect(title(page)).toHaveText("Review and sign up");
    await hub(page).getByRole("button", { name: "Sign up" }).click();
    await expect(title(page)).toHaveText("You're signed up!");

    const { data: regs } = await db.from("volunteer_registrations").select("party_id, status, people!volunteer_registrations_person_id_fkey!inner(first_name, last_name)").eq("people.last_name", `Rsvp${tag}`);
    expect(regs?.map((r) => [(r.people as unknown as { first_name: string }).first_name, r.status, r.party_id === partyId]).sort()).toEqual([
      ["Rosa", "awaiting_agreement", true],
      ["Tom", "incomplete", true],
    ]);
    const { data: party } = await db.from("volunteer_parties").select("intake_finished_at").eq("id", partyId).single();
    expect(party?.intake_finished_at).not.toBeNull();
  });

  test("the webhook only acts on Eventbrite order URLs, and the jobs wait for a connection", async ({ request }) => {
    const ignored = await request.post("/api/webhooks/eventbrite", { data: { api_url: "https://evil.example/v3/orders/1/" } });
    expect(await ignored.json()).toEqual({ ok: true, ignored: true });
    const order = await request.post("/api/webhooks/eventbrite", { data: { api_url: "https://www.eventbriteapi.com/v3/orders/123/" } });
    expect(await order.json()).toEqual({ ok: true, outcome: "not_connected" });
    for (const job of ["eventbrite-intake", "eventbrite-capacity"]) {
      const run = await request.get(`/api/jobs/${job}`, { headers: { authorization: `Bearer ${CRON_TEST_SECRET}` } });
      expect(await run.json()).toMatchObject({ ok: true, summary: { skipped: "not_connected" } });
    }
  });

  test("Vercel's one daily cron runs every job in turn, each recorded on its own", async ({ request }) => {
    const run = await request.get("/api/jobs/daily", { headers: { authorization: `Bearer ${CRON_TEST_SECRET}` } });
    expect(run.status()).toBe(200);
    const body = (await run.json()) as { ok: boolean; results: Record<string, { ok: boolean }> };
    expect(Object.keys(body.results)).toEqual(["eventbrite-intake", "cutoff", "reminders", "eventbrite-capacity", "exports-purge", "retention"]);
    expect(Object.values(body.results).every((r) => r.ok)).toBe(true);
    expect((await request.get("/api/jobs/daily")).status()).toBe(401);
  });
});
