import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env.server", () => {
  const values = { CONSTANT_CONTACT_CLIENT_ID: "client", CONSTANT_CONTACT_REFRESH_TOKEN: "refresh", CONSTANT_CONTACT_LIST_ID: "list-1" } as Record<string, string>;
  return { env: () => values, requireEnv: (key: string) => values[key] };
});

const { addToNewsletter, resetTokenCache } = await import("./constant-contact");

function fakeFetch(responses: { status: number; body?: unknown }[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = responses.shift()!;
    return new Response(JSON.stringify(next.body ?? {}), { status: next.status });
  }) as unknown as typeof fetch;
  return { fn, calls };
}

describe("addToNewsletter", () => {
  beforeEach(() => resetTokenCache());

  it("refreshes a token, then adds the address to the list", async () => {
    const { fn, calls } = fakeFetch([{ status: 200, body: { access_token: "tok", expires_in: 86400 } }, { status: 201 }]);
    await addToNewsletter("ada@example.com", fn);
    expect(calls[0].url).toContain("/oauth2/default/v1/token");
    expect(String(calls[0].init.body)).toContain("grant_type=refresh_token");
    expect(calls[1].url).toBe("https://api.cc.email/v3/contacts/sign_up_form");
    expect(JSON.parse(String(calls[1].init.body))).toEqual({ email_address: "ada@example.com", list_memberships: ["list-1"] });
    expect((calls[1].init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
  });

  it("reuses the cached token", async () => {
    const { fn, calls } = fakeFetch([{ status: 200, body: { access_token: "tok", expires_in: 86400 } }, { status: 201 }, { status: 200 }]);
    await addToNewsletter("a@example.com", fn);
    await addToNewsletter("b@example.com", fn);
    expect(calls.filter((c) => c.url.includes("oauth2"))).toHaveLength(1);
  });

  it("throws on failure so the form never shows a false success", async () => {
    const { fn } = fakeFetch([{ status: 200, body: { access_token: "tok", expires_in: 86400 } }, { status: 500 }]);
    await expect(addToNewsletter("a@example.com", fn)).rejects.toThrow("sign-up 500");
  });
});
