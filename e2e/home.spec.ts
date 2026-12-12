import { expect, test } from "@playwright/test";
import { axeViolations } from "./a11y";

/* Slice 3.1: Home (spec §10.1), as revised in the design review of 2026-12-01. */
test.describe("home", () => {
  test("one h1, the sections in order, and no WCAG A/AA violations", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Empowering and providing hope through education, health, and wellness");
    const h2s = await page.locator("main h2").allTextContents();
    expect(h2s.slice(0, 6)).toEqual(["Who we are", "Our sponsors", "Our impact", "Upcoming events", "Our programs", "Let's explore your next steps, together"]);
    // The co-founder's words beside the team photo, right under the hero.
    await expect(page.getByRole("region", { name: "Who we are" }).locator("blockquote")).toContainText("Bringing hope and healing");
    expect(await axeViolations(page)).toEqual([]);
  });

  test("impact numbers are real values in the server HTML (no count-up)", async ({ request }) => {
    const html = await (await request.get("/")).text();
    expect(html).toContain("353,000+");
    expect(html).toContain("Free meals served");
  });

  test("links to all six programs; the Hub buttons live in the header, not repeated in the hero", async ({ page }) => {
    await page.goto("/");
    const programs = page.getByRole("region", { name: "Our programs" }).getByRole("listitem").getByRole("link");
    await expect(programs).toHaveCount(6);
    await expect(page.getByRole("banner").getByRole("link", { name: "Give", exact: true }).first()).toHaveAttribute("href", "/?action=give");
    // Design review 2026-12-12: one set of Volunteer / Give / Get Help per page.
    await expect(page.getByRole("main").getByRole("link", { name: "Give", exact: true })).toHaveCount(0);
  });

  test("the header is transparent over the hero, then solid", async ({ page }) => {
    await page.goto("/");
    const header = page.getByRole("banner");
    await expect(header).toHaveAttribute("data-transparent");
    // Under load the first scroll can land before the header hydrates; scroll until it reacts.
    await expect(async () => {
      await page.mouse.wheel(0, 400);
      await expect(header).not.toHaveAttribute("data-transparent", { timeout: 1000 });
    }).toPass({ timeout: 15_000 });
  });
});
