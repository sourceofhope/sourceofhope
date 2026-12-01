import { describe, expect, it } from "vitest";
import { decodeLinkSession, encodeLinkSession, linkSecret, type LinkSession } from "./session";

const session: LinkSession = { linkId: "l1", purpose: "manage", subjectType: "party", subjectId: "p1", expiresAt: 2_000_000 };

describe("link sessions", () => {
  it("round-trips a signed session", () => {
    expect(decodeLinkSession(encodeLinkSession(session, "s3cret"), "s3cret", 1_000_000)).toEqual(session);
  });

  it("rejects a tampered or foreign cookie", () => {
    const value = encodeLinkSession(session, "s3cret");
    const [payload, sig] = value.split(".");
    const forged = Buffer.from(JSON.stringify({ ...session, subjectId: "someone-else" })).toString("base64url");
    expect(decodeLinkSession(`${forged}.${sig}`, "s3cret", 1_000_000)).toBeNull();
    expect(decodeLinkSession(value, "other-secret", 1_000_000)).toBeNull();
    expect(decodeLinkSession(`${payload}`, "s3cret", 1_000_000)).toBeNull();
    expect(decodeLinkSession(undefined, "s3cret")).toBeNull();
  });

  it("expires", () => {
    expect(decodeLinkSession(encodeLinkSession(session, "s3cret"), "s3cret", 2_000_001)).toBeNull();
  });

  it("derives a secret when none is configured", () => {
    expect(linkSecret({ LINK_SESSION_SECRET: "explicit" })).toBe("explicit");
    expect(linkSecret({ SUPABASE_SERVICE_ROLE_KEY: "k" })).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(() => linkSecret({})).toThrow();
  });
});
