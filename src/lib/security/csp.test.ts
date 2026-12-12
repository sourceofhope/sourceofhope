import { describe, expect, it } from "vitest";
import { newNonce, publicCsp, staffCsp } from "./csp";

const directive = (policy: string, name: string) => policy.split("; ").find((d) => d.startsWith(`${name} `))?.split(" ").slice(1) ?? [];

describe("staffCsp", () => {
  const policy = staffCsp({ nonce: "abc123" });

  it("runs only scripts carrying the request's nonce, and nothing from other origins", () => {
    expect(directive(policy, "script-src")).toEqual(["'self'", "'nonce-abc123'", "'strict-dynamic'"]);
    expect(policy).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(directive(policy, "connect-src")).toEqual(["'self'"]);
  });

  it("allows eval in development only", () => {
    expect(policy).not.toContain("'unsafe-eval'");
    expect(directive(staffCsp({ nonce: "n", dev: true }), "script-src")).toContain("'unsafe-eval'");
  });
});

describe("publicCsp", () => {
  const policy = publicCsp();

  it("keeps the baseline: no framing, no plugins, no base or form hijacking", () => {
    for (const p of [policy, staffCsp({ nonce: "n" })]) {
      expect(directive(p, "frame-ancestors")).toEqual(["'none'"]);
      expect(directive(p, "object-src")).toEqual(["'none'"]);
      expect(directive(p, "base-uri")).toEqual(["'self'"]);
      expect(directive(p, "form-action")).toEqual(["'self'"]);
      expect(directive(p, "default-src")).toEqual(["'self'"]);
      expect(p).toContain("report-uri /api/csp-report");
    }
  });

  it("allows the payment, analytics and video hosts the site uses, and no wildcards beyond them", () => {
    expect(directive(policy, "script-src")).toEqual(expect.arrayContaining(["https://js.stripe.com", "https://*.paypal.com", "https://*.googletagmanager.com"]));
    expect(directive(policy, "frame-src")).toEqual(expect.arrayContaining(["https://js.stripe.com", "https://www.youtube-nocookie.com"]));
    expect(directive(policy, "connect-src")).toEqual(expect.arrayContaining(["https://api.stripe.com", "https://*.google-analytics.com"]));
    expect(policy).not.toMatch(/(^|\s)(\*|https:|http:)(\s|;|$)/);
    expect(policy).not.toContain("'unsafe-eval'");
  });
});

describe("newNonce", () => {
  it("is fresh each time and base64", () => {
    const a = newNonce();
    expect(a).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(newNonce()).not.toBe(a);
  });
});
