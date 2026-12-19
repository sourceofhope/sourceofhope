import { expect, test, type Page } from "@playwright/test";
import { hasDatabase, signInAs } from "./staff-session";

/*
 * Content Security Policy, enforced (slice 8.1): the public site with its
 * host allowlist, the Staff Portal with a fresh nonce per request, and no
 * violations on the key journeys. Violations are recorded in the top page
 * only; Stripe's and PayPal's frames run under their own policies.
 */

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Policy checks run once, on desktop");
});

type Violation = { directive: string; blocked: string };

async function watchViolations(page: Page) {
  await page.addInitScript(() => {
    if (window.top !== window) return;
    const seen: { directive: string; blocked: string }[] = [];
    (window as unknown as { __csp: typeof seen }).__csp = seen;
    document.addEventListener("securitypolicyviolation", (e) => {
      let blocked = e.blockedURI;
      try {
        blocked = new URL(blocked).origin;
      } catch {}
      seen.push({ directive: e.effectiveDirective, blocked: `${blocked} ${e.sourceFile ? new URL(e.sourceFile, location.href).origin : ""}`.trim() });
    });
  });
  return async (): Promise<Violation[]> => page.evaluate(() => (window as unknown as { __csp?: Violation[] }).__csp ?? []);
}

/** Let late scripts (analytics, GTM) run before reading violations. */
const settle = (page: Page) => page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);

const policyOf = async (page: Page, path: string) => (await page.request.get(path)).headers()["content-security-policy"] ?? "";

test("public pages carry the allowlist policy; the Staff Portal a fresh nonce each request", async ({ page }) => {
  const home = await policyOf(page, "/");
  expect(home).toContain("frame-ancestors 'none'");
  expect(home).toContain("script-src 'self' 'unsafe-inline'");
  expect(home).not.toContain("'nonce-");

  const first = await page.request.get("/staff/sign-in");
  const second = await page.request.get("/staff/sign-in");
  const nonceOf = (policy: string | undefined) => /'nonce-([^']+)'/.exec(policy ?? "")?.[1];
  const nonce = nonceOf(first.headers()["content-security-policy"]);
  expect(nonce).toBeTruthy();
  expect(nonceOf(second.headers()["content-security-policy"])).not.toBe(nonce);
  expect(first.headers()["content-security-policy"]).toContain("'strict-dynamic'");
  expect(/script-src [^;]*/.exec(first.headers()["content-security-policy"] ?? "")?.[0]).not.toContain("'unsafe-inline'");
  // Next puts the request's nonce on its scripts.
  expect(await first.text()).toContain(`nonce="${nonce}"`);
});

test("no violations across the public site, the Hub and the give flow", async ({ page }) => {
  test.setTimeout(120_000);
  const violations = await watchViolations(page);
  for (const path of ["/", "/events", "/programs", "/media", "/store", "/contact", "/about"]) {
    await page.goto(path);
    await settle(page);
    expect(await violations(), path).toEqual([]);
  }

  await page.goto("/?action=give");
  const hub = page.getByRole("dialog");
  await hub.getByRole("radio", { name: /One-time/ }).check();
  await hub.getByRole("button", { name: "Continue" }).click();
  await expect(hub.locator("#hub-title")).toHaveText("How much would you like to give?");
  await hub.getByRole("button", { name: "Continue" }).click();
  await expect(hub.locator("#hub-title")).toHaveText("Your details");
  await hub.getByRole("textbox", { name: "First name" }).fill("Test");
  await hub.getByRole("textbox", { name: "Last name" }).fill("Donor");
  await hub.getByRole("textbox", { name: "Email" }).fill("donor@example.com");
  await hub.getByRole("button", { name: "Continue" }).click();
  // Stripe's card form when keys are set; a paused notice when they aren't.
  await expect(hub.getByText("Online giving is paused").or(page.locator('iframe[title="Secure payment input frame"]').first())).toBeVisible({ timeout: 20_000 });
  await settle(page);
  expect(await violations()).toEqual([]);
});

test("no violations in the Staff Portal, and its pages still run their scripts", async ({ page }) => {
  test.setTimeout(120_000);
  test.skip(!hasDatabase(), "Needs the local Supabase stack");
  const violations = await watchViolations(page);
  await signInAs(page, { isAdmin: true });
  for (const path of ["/staff/events", "/staff/events/00000000-0000-4000-8000-000000000002", "/staff/events/00000000-0000-4000-8000-000000000002/attendees", "/staff/inquiries", "/staff/store", "/staff/people", "/staff/toolbox", "/staff/toolbox/links", "/staff/toolbox/giving", "/staff/toolbox/scanner"]) {
    await page.goto(path);
    await settle(page);
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    expect(await violations(), path).toEqual([]);
  }
  // A client-side navigation only works if the nonce let Next's scripts run.
  await page.getByRole("navigation", { name: "Staff Portal" }).getByRole("link", { name: "Events" }).click();
  await expect(page).toHaveURL(/\/staff\/events$/);
  await expect(page.getByRole("heading", { level: 1, name: "Events" })).toBeVisible();
  expect(await violations()).toEqual([]);
});

test("violation reports are accepted and reduced to what's safe to log", async ({ request }) => {
  const sent = await request.post("/api/csp-report", {
    headers: { "content-type": "application/csp-report" },
    data: JSON.stringify({ "csp-report": { "document-uri": "http://localhost/events?x=1", "effective-directive": "img-src", "blocked-uri": "https://example.com/a.png" } }),
  });
  expect(sent.status()).toBe(204);
  expect((await request.post("/api/csp-report", { headers: { "content-type": "application/json" }, data: Buffer.from("not json") })).status()).toBe(400);
});
