import { expect, test, type Page } from "@playwright/test";
import { axeViolations } from "./a11y";

/*
 * Phase 4: the Action Hub (spec §9, 02 §3). Uses the seeded local events
 * (supabase/seed.sql): a guest-only food distribution, a volunteer-only
 * packing night, a two-sided meal service and a partner health fair.
 */

const hub = (page: Page) => page.getByRole("dialog");
const title = (page: Page) => hub(page).locator("#hub-title");

async function openFromHeader(page: Page, name: "Give" | "Get Help") {
  const inBar = page.getByRole("banner").getByRole("link", { name, exact: true });
  if (await inBar.isVisible()) {
    await inBar.click();
  } else {
    // Phones keep Get Help in the menu (design review 2026-12-01).
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("dialog").getByRole("link", { name, exact: true }).click();
  }
  await expect(hub(page)).toBeVisible();
}

test.describe("opening and closing", () => {
  test("a header link opens the Hub in place, focus moves to the title, Escape closes and focus returns", async ({ page }) => {
    await page.goto("/about?utm_source=print");
    await openFromHeader(page, "Give");
    await expect(page).toHaveURL(/\/about\?action=give&utm_source=print$/);
    await expect(title(page)).toBeFocused();
    await expect(hub(page).getByRole("tab", { name: "Give" })).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Escape");
    await expect(hub(page)).toBeHidden();
    await expect(page).toHaveURL(/\/about\?utm_source=print$/);
    await expect(page.getByRole("banner").getByRole("link", { name: "Give", exact: true })).toBeFocused();
  });

  test("Back closes the Hub, Forward reopens it", async ({ page }) => {
    await page.goto("/about");
    await openFromHeader(page, "Get Help");
    await page.goBack();
    await expect(hub(page)).toBeHidden();
    await expect(page).toHaveURL(/\/about$/);
    await page.goForward();
    await expect(hub(page)).toBeVisible();
    await expect(page).toHaveURL(/\/about\?action=help$/);
  });

  test("each step is a history entry; closing goes back past all of them", async ({ page }) => {
    await page.goto("/about");
    await openFromHeader(page, "Get Help");
    await hub(page).getByRole("radio", { name: "Food" }).check();
    await hub(page).getByRole("button", { name: "Continue" }).click();
    await expect(title(page)).toHaveText("Free food");
    await expect(page).toHaveURL(/\?action=help&need=food$/);
    await page.goBack();
    await expect(title(page)).toHaveText("What do you need?");
    await page.goForward();
    await expect(title(page)).toHaveText("Free food");
    await hub(page).getByRole("button", { name: "Close" }).click();
    await expect(hub(page)).toBeHidden();
    await expect(page).toHaveURL(/\/about$/);
    // The Hub entries are behind us: Back leaves the page, it doesn't reopen a step.
    await page.goBack();
    await expect(page).not.toHaveURL(/action=/);
  });

  test("switching doors on a landing doesn't add history", async ({ page }) => {
    await page.goto("/about");
    await openFromHeader(page, "Give");
    await hub(page).getByRole("tab", { name: "Volunteer" }).click();
    await expect(page).toHaveURL(/\?action=volunteer$/);
    await page.goBack();
    await expect(hub(page)).toBeHidden();
  });

  test("a deep link opens the step; Back goes up a level; close keeps UTMs; focus goes to main", async ({ page }) => {
    await page.goto("/?action=help&need=food&utm_campaign=flyer_2026_12");
    await expect(title(page)).toHaveText("Free food");
    await hub(page).getByRole("button", { name: "Back" }).click();
    await expect(title(page)).toHaveText("What do you need?");
    await expect(page).toHaveURL(/\/\?action=help&utm_campaign=flyer_2026_12$/);
    await hub(page).getByRole("button", { name: "Close" }).click();
    await expect(hub(page)).toBeHidden();
    await expect(page).toHaveURL(/\/\?utm_campaign=flyer_2026_12$/);
    await expect(page.locator("#main")).toBeFocused();
  });

  test("invalid values are dropped and the URL made canonical", async ({ page }) => {
    await page.goto("/?utm_source=qr&action=give&type=yearly&step=amount&ref=x");
    await expect(title(page)).toHaveText("How would you like to give?");
    await expect(page).toHaveURL(/\/\?action=give&utm_source=qr$/);
  });

  test("the backdrop closes a door landing", async ({ page, isMobile }) => {
    test.skip(isMobile, "On phones the Hub covers the screen");
    await page.goto("/about");
    await openFromHeader(page, "Give");
    await page.mouse.click(5, 5);
    await expect(hub(page)).toBeHidden();
  });
});

test.describe("event details", () => {
  test("a two-sided event opens on the volunteer side; view=guest picks the other", async ({ page }) => {
    await page.goto("/events?event=serving-hope-meal-service");
    await expect(title(page)).toHaveText("Serving Hope meal service");
    await expect(hub(page).getByRole("tab", { name: "For volunteers" })).toHaveAttribute("aria-selected", "true");
    await expect(hub(page).getByText("Setup and serving")).toBeVisible();
    await expect(hub(page).getByRole("button", { name: "Volunteer at this event" })).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);

    await hub(page).getByRole("tab", { name: "For guests" }).click();
    await expect(page).toHaveURL(/\?event=serving-hope-meal-service&view=guest$/);
    await expect(hub(page).getByText("No sign-up needed. Just come.")).toBeVisible();
    await expect(hub(page).getByRole("button", { name: "Volunteer at this event" })).toHaveCount(0);
  });

  test("a guest-only event has no toggle and sits under Get Help; Add to calendar is an .ics download", async ({ page, request }) => {
    await page.goto("/events?event=community-food-distribution");
    await expect(title(page)).toHaveText("Community food distribution");
    // Event details open in the full Hub, under the door that fits (design review 2026-12-09).
    await expect(hub(page).getByRole("tablist")).toHaveCount(1);
    await expect(hub(page).getByRole("tab", { name: "Get Help" })).toHaveAttribute("aria-selected", "true");
    await expect(hub(page).getByRole("tab", { name: "For guests" })).toHaveCount(0);
    const ics = await request.get("/api/hub/event/community-food-distribution/ics");
    expect(ics.headers()["content-type"]).toContain("text/calendar");
    expect(await ics.text()).toContain("SUMMARY:Community food distribution");
  });

  test("a partner event links out to the partner's sign-up", async ({ page }) => {
    await page.goto("/events?event=partner-health-fair");
    await expect(hub(page).getByRole("link", { name: /Sign up on Partner organization/ })).toHaveAttribute("href", "https://example.org/health-fair");
    expect(await axeViolations(page)).toEqual([]);
  });

  test("an unknown event says so", async ({ page }) => {
    await page.goto("/events?event=no-such-event");
    await expect(title(page)).toHaveText("We couldn't find that event");
  });

  test("Volunteer at this event moves to the volunteer flow", async ({ page }) => {
    await page.goto("/events?event=food-packing-night");
    // The agreements, by name, from the agreement library (design review 2026-12-12).
    await expect(hub(page).getByText("Everyone signs online when they sign up: Volunteer agreement and Serving Hope addendum.")).toBeVisible();
    await hub(page).getByRole("button", { name: "Volunteer at this event" }).click();
    await expect(page).toHaveURL(/\?action=volunteer&event=food-packing-night&step=shift$/);
  });
});

test.describe("get help", () => {
  test("need → services and events → detail, with the emergency footer, no third-party requests and no WCAG A/AA violations", async ({ page, baseURL }) => {
    const origin = new URL(baseURL!).origin;
    const thirdParty: string[] = [];
    page.on("request", (request) => {
      const url = request.url();
      if (!url.startsWith(origin) && !url.startsWith("data:")) thirdParty.push(url);
    });

    await page.goto("/?action=help");
    await expect(title(page)).toHaveText("What do you need?");
    await expect(hub(page).getByRole("complementary", { name: "Emergency numbers" })).toContainText("988");
    expect(await axeViolations(page)).toEqual([]);

    await hub(page).getByRole("radio", { name: "Something else" }).check();
    await expect(hub(page).getByText("for help with housing, bills, food and more")).toBeVisible();

    await hub(page).getByRole("radio", { name: "Food" }).check();
    await hub(page).getByRole("button", { name: "Continue" }).click();
    await expect(hub(page).getByRole("heading", { name: "What we offer" })).toBeVisible();
    await expect(hub(page).getByRole("heading", { name: "Upcoming events" })).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);

    await hub(page).getByRole("button", { name: "Details: Free meals at our events" }).click();
    await expect(title(page)).toHaveText("Free meals at our events");
    await expect(hub(page).getByRole("complementary", { name: "Emergency numbers" })).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);

    await page.goBack();
    await hub(page).getByRole("button", { name: "Details: Community food distribution" }).click();
    await expect(title(page)).toHaveText("Community food distribution");
    await expect(hub(page).getByRole("tablist")).toHaveCount(0);

    // Analytics scripts aren't part of Get Help; filter Vercel's own first-party paths only.
    expect(thirdParty.filter((url) => !url.includes("/_vercel/")).map((url) => new URL(url).host + new URL(url).pathname)).toEqual([]);
  });

  test("opened from a page that loaded Google's tags, Get Help sends them nothing", async ({ page, baseURL }) => {
    const origin = new URL(baseURL!).origin;
    // Let the page's own tags finish loading and reporting /about first.
    const ga4Loaded = page.waitForResponse(/gtag\/js\?id=G-/, { timeout: 20_000 }).catch(() => null);
    await page.goto("/about");
    await ga4Loaded;
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1500);
    const thirdParty: string[] = [];
    page.on("request", (request) => {
      if (!request.url().startsWith(origin)) thirdParty.push(request.url());
    });
    await openFromHeader(page, "Get Help");
    await hub(page).getByRole("radio", { name: "Food" }).check();
    await hub(page).getByRole("button", { name: "Continue" }).click();
    await expect(hub(page).getByRole("heading", { name: "What we offer" })).toBeVisible();
    // Give any late tag a moment to fire (link prefetches keep the network busy, so no networkidle).
    await page.waitForTimeout(2000);
    expect(thirdParty.map((url) => new URL(url).host + new URL(url).pathname)).toEqual([]);
  });

  test("a service that starts with a call offers the phone number", async ({ page }) => {
    await page.goto("/?action=help&need=health&service=wellness-clinic");
    await expect(hub(page).getByRole("link", { name: "Call (469) 969-0244" })).toHaveAttribute("href", "tel:+14699690244");
  });
});

test.describe("volunteer door", () => {
  test("lists events with shifts and spots left", async ({ page }) => {
    await page.goto("/?action=volunteer");
    await expect(title(page)).toHaveText("Choose an event");
    await expect(hub(page).getByRole("heading", { name: "Food packing night" })).toBeVisible();
    await expect(hub(page).getByRole("heading", { name: "Community food distribution" })).toHaveCount(0);
    await expect(hub(page).getByText(/spots left/).first()).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);
  });
});

test.describe("give door", () => {
  test("type cards with the type pre-selected; no WCAG A/AA violations", async ({ page }) => {
    await page.goto("/?action=give&type=monthly");
    await expect(hub(page).getByRole("radio", { name: /Monthly/ })).toBeChecked();
    expect(await axeViolations(page)).toEqual([]);
  });
});

test.describe("retired URLs open the right door (4.8)", () => {
  const DOORS: [string, RegExp][] = [
    ["/donate", /One-time/],
    ["/members", /Monthly/],
    ["/sponsor", /As a business/],
    ["/planned-giving", /Planned giving/],
  ];
  for (const [path, type] of DOORS) {
    test(`${path} opens Give with its type chosen and UTMs kept`, async ({ page }) => {
      await page.goto(`${path}?utm_source=email&utm_campaign=year_end_2026_12`);
      await expect(hub(page).getByRole("radio", { name: type })).toBeChecked();
      expect(new URL(page.url()).searchParams.get("utm_source")).toBe("email");
      expect(new URL(page.url()).searchParams.get("utm_campaign")).toBe("year_end_2026_12");
    });
  }
});

/** Fill the details step, then the Stripe card form. False when Stripe isn't configured (CI). */
async function fillDetailsAndCard(page: Page, card: string) {
  await hub(page).getByRole("textbox", { name: "First name" }).fill("Test");
  await hub(page).getByRole("textbox", { name: "Last name" }).fill("Donor");
  await hub(page).getByRole("textbox", { name: "Email" }).fill("donor@example.com");
  await hub(page).getByRole("button", { name: "Continue" }).click();
  await expect(title(page)).toHaveText("Payment");
  const unavailable = hub(page).getByText("Online giving is paused");
  const stripeFrame = page.locator('iframe[title="Secure payment input frame"]').first();
  await expect(unavailable.or(stripeFrame)).toBeVisible({ timeout: 20_000 });
  if (await unavailable.isVisible()) return false;
  const frame = page.frameLocator('iframe[title="Secure payment input frame"]').first();
  await frame.getByRole("textbox", { name: "Card number" }).fill(card);
  await frame.getByRole("textbox", { name: /Expiration/ }).fill("12 / 34");
  await frame.getByRole("textbox", { name: "Security code" }).fill("123");
  const zip = frame.getByRole("textbox", { name: /ZIP/ });
  if (await zip.isVisible().catch(() => false)) await zip.fill("75075");
  return true;
}

test.describe("give: one-time and monthly (4.4)", () => {
  // The card tests talk to Stripe's test mode over the network: once, on desktop, one at a time.
  test.describe.configure({ mode: "serial" });
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== "desktop" && testInfo.title.includes("card"), "Stripe test-mode checks run on desktop only");
  });

  test("amount → details, with the fee line, errors in a summary and deep-link normalization", async ({ page }) => {
    await page.goto("/?action=give&type=once&step=payment");
    // No details yet: the link lands on the first step that isn't complete.
    await expect(page).toHaveURL(/step=details/);
    await page.goto("/?action=give");
    await hub(page).getByRole("radio", { name: /One-time/ }).check();
    await hub(page).getByRole("button", { name: "Continue" }).click();
    await expect(title(page)).toHaveText("How much would you like to give?");
    await expect(hub(page).getByRole("radio", { name: "$100", exact: true })).toBeChecked();
    await hub(page).getByRole("radio", { name: "$50", exact: true }).check();
    await expect(hub(page).getByRole("checkbox", { name: /cover card processing fees \(\$1\.50\)/ })).toBeVisible();
    await hub(page).getByRole("radio", { name: "Other amount" }).check();
    await hub(page).getByRole("textbox", { name: "Amount in dollars" }).fill("3");
    await hub(page).getByRole("button", { name: "Continue" }).click();
    await expect(hub(page).getByText("Enter at least $5.")).toBeVisible();
    await hub(page).getByRole("textbox", { name: "Amount in dollars" }).fill("40");
    expect(await axeViolations(page)).toEqual([]);
    await hub(page).getByRole("button", { name: "Continue" }).click();

    await expect(title(page)).toHaveText("Your details");
    await hub(page).getByRole("button", { name: "Continue" }).click();
    await expect(hub(page).getByRole("link", { name: /First name/ })).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);
    await page.goBack();
    await expect(title(page)).toHaveText("How much would you like to give?");
    await expect(hub(page).getByRole("textbox", { name: "Amount in dollars" })).toHaveValue("40");
  });

  test("a test card completes a one-time gift; Back then closes the Hub", async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto("/about");
    await openFromHeader(page, "Give");
    await hub(page).getByRole("radio", { name: /One-time/ }).check();
    await hub(page).getByRole("button", { name: "Continue" }).click();
    await hub(page).getByRole("radio", { name: "$25", exact: true }).check();
    await hub(page).getByRole("button", { name: "Continue" }).click();
    test.skip(!(await fillDetailsAndCard(page, "4242424242424242")), "Stripe test keys aren't configured here");
    await hub(page).getByRole("button", { name: "Give $25" }).click();
    await expect(title(page)).toHaveText("Thank you!", { timeout: 30_000 });
    await expect(hub(page).getByText("A receipt is on its way to d•••@example.com.")).toBeVisible();
    await expect(page).toHaveURL(/step=done&ref=/);
    await page.goBack();
    await expect(hub(page)).toBeHidden();
    await expect(page).toHaveURL(/\/about$/);
  });

  test("a declined card says why and keeps the payment form open", async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto("/?action=give&type=once&step=amount");
    await hub(page).getByRole("button", { name: "Continue" }).click();
    test.skip(!(await fillDetailsAndCard(page, "4000000000000002")), "Stripe test keys aren't configured here");
    await hub(page).getByRole("button", { name: "Give $100" }).click();
    await expect(hub(page).getByText(/declined/i).first()).toBeVisible({ timeout: 30_000 });
    await expect(title(page)).toHaveText("Payment");
  });

  test("a monthly gift completes and explains how to cancel", async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto("/?action=give&type=monthly&step=amount");
    await hub(page).getByRole("button", { name: "Continue" }).click();
    test.skip(!(await fillDetailsAndCard(page, "4242424242424242")), "Stripe test keys aren't configured here");
    await hub(page).getByRole("button", { name: "Give $25 monthly" }).click();
    await expect(title(page)).toHaveText("Thank you!", { timeout: 30_000 });
    await expect(hub(page).getByText("Manage or cancel any time from the link in your receipt.")).toBeVisible();
  });
});

test.describe("give: planned and business (4.5, 4.6)", () => {
  test("planned giving: learn → inquiry → thank-you", async ({ page }) => {
    // Inquiries are rate-limited per caller; give this run its own address.
    await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
    await page.goto("/?action=give&type=planned");
    await hub(page).getByRole("button", { name: "Continue" }).click();
    await expect(title(page)).toHaveText("Planned giving");
    expect(await axeViolations(page)).toEqual([]);
    await hub(page).getByRole("button", { name: "Talk with us" }).click();
    await expect(title(page)).toHaveText("Tell us how to reach you");
    await hub(page).getByRole("radio", { name: "Phone call" }).check();
    await hub(page).getByRole("textbox", { name: "First name" }).fill("Pat");
    await hub(page).getByRole("textbox", { name: "Last name" }).fill("Planner");
    await hub(page).getByRole("textbox", { name: "Email" }).fill("pat@example.com");
    await hub(page).getByRole("button", { name: "Send" }).click();
    await expect(hub(page).getByText("Enter a phone number so we can call you.").first()).toBeVisible();
    await hub(page).getByRole("textbox", { name: "Phone" }).fill("(469) 555-0100");
    expect(await axeViolations(page)).toEqual([]);
    await hub(page).getByRole("button", { name: "Send" }).click();
    await expect(title(page)).toHaveText("Thank you. We'll be in touch");
    await page.goBack();
    await expect(hub(page)).toBeHidden();
  });

  test("business: with no tiers set yet, it goes straight to the inquiry", async ({ page }) => {
    await page.goto("/?action=give&type=business");
    await hub(page).getByRole("button", { name: "Continue" }).click();
    await expect(title(page)).toHaveText("Tell us about your business");
    await expect(hub(page).getByRole("checkbox", { name: "It's OK to list our logo in the partner directory" })).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);
  });
});
