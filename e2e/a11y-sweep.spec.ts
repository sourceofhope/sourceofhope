import { expect, test, type Page } from "@playwright/test";
import { axeViolations } from "./a11y";

/*
 * Accessibility sweep (slice 8.2), on desktop and phone: every public page
 * in the sitemap plus the Hub's doors, checked for WCAG 2.2 A/AA (axe),
 * reflow at 320px (1.4.10), text spacing (1.4.12), and the keyboard paths
 * automated rules can't see. Each test gathers every failure before
 * asserting, so one run lists them all.
 */

test.describe.configure({ timeout: 300_000 });

async function sitemapPaths(page: Page): Promise<string[]> {
  const xml = await (await page.request.get("/sitemap.xml")).text();
  const paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  return [...new Set(paths)].filter((p) => !p.startsWith("/es"));
}

const HUB_DOORS = ["/?action=give", "/?action=volunteer", "/?action=help", "/?action=give&type=monthly", "/?action=give&type=business"];

/** The first listed event's details in the Hub, if any event is listed. */
async function eventDetailsPath(page: Page): Promise<string | null> {
  await page.goto("/events");
  return page.locator('a[href*="event="]').first().getAttribute("href").catch(() => null);
}

/** No sideways scrolling: content fits the viewport width. */
const overflowsSideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);

test("every public page and Hub door passes WCAG 2.2 A/AA checks", async ({ page }) => {
  const paths = [...(await sitemapPaths(page)), "/this-page-does-not-exist", ...HUB_DOORS];
  const details = await eventDetailsPath(page);
  if (details) paths.push(details);
  const failures: string[] = [];
  for (const path of paths) {
    await page.goto(path);
    await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
    for (const v of await axeViolations(page)) failures.push(`${path}: ${v}`);
  }
  expect(failures).toEqual([]);
});

test("pages reflow at 320px and survive WCAG text spacing without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const failures: string[] = [];
  for (const path of await sitemapPaths(page)) {
    await page.goto(path);
    if (await overflowsSideways(page)) failures.push(`${path}: scrolls sideways at 320px`);
    // WCAG 1.4.12: line height 1.5, paragraph spacing 2em, letter spacing 0.12em, word spacing 0.16em.
    await page.addStyleTag({ content: "* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }" });
    if (await overflowsSideways(page)) failures.push(`${path}: scrolls sideways with text spacing`);
  }
  expect(failures).toEqual([]);
});

test("the skip link comes first and moves focus to the main content", async ({ page }) => {
  await page.goto("/about");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => Boolean(document.activeElement?.closest("main")))).toBe(true);
});

test("the Hub keeps focus inside, closes on Escape and returns focus to what opened it", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "The header's Give button is in the menu on phones");
  await page.goto("/about");
  const trigger = page.getByRole("banner").getByRole("link", { name: "Give", exact: true });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const hub = page.getByRole("dialog");
  await expect(hub).toBeVisible();
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press("Tab");
    expect(await hub.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(hub).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("every control reached by Tab shows a visible focus indicator", async ({ page }) => {
  const failures: string[] = [];
  for (const path of ["/", "/events", "/programs", "/contact", "/store"]) {
    await page.goto(path);
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      const info = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return null;
        const style = getComputedStyle(el);
        const ring = style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0;
        const shadow = style.boxShadow !== "none";
        // Stretched card links draw their ring on ::after, around the whole card.
        const after = getComputedStyle(el, "::after").boxShadow !== "none";
        return { ok: ring || shadow || after, label: `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40)}"` };
      });
      if (info && !info.ok) failures.push(`${path}: ${info.label}`);
    }
  }
  expect([...new Set(failures)]).toEqual([]);
});
