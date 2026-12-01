import { generateKeyPairSync, createVerify } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { accessToken, agreementStatusFor, authHost, createEnvelope, envelopeBody, jwtAssertion, recipientView, resetDocuSignToken, type DocuSignConfig } from "./client";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });

const config: DocuSignConfig = {
  integrationKey: "ik",
  userId: "user",
  accountId: "acct",
  privateKey,
  baseUri: "https://demo.docusign.net",
  templates: { general: "tpl-general", serving_hope_addendum: "tpl-addendum" },
};

function fakeFetch() {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (url.endsWith("/oauth/token")) return new Response(JSON.stringify({ access_token: "at", expires_in: 3600 }));
    if (url.endsWith("/envelopes")) return new Response(JSON.stringify({ envelopeId: "env-1" }));
    if (url.includes("/views/recipient")) return new Response(JSON.stringify({ url: "https://demo.docusign.net/sign/xyz" }));
    return new Response("{}", { status: 404 });
  }) as unknown as typeof fetch;
  return { fn, calls };
}

describe("JWT grant", () => {
  beforeEach(() => resetDocuSignToken());

  it("signs an RS256 assertion for the right audience", () => {
    const [header, claims, signature] = jwtAssertion(config, 1_800_000_000_000).split(".");
    expect(JSON.parse(Buffer.from(header, "base64url").toString())).toEqual({ alg: "RS256", typ: "JWT" });
    expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toMatchObject({ iss: "ik", sub: "user", aud: "account-d.docusign.com", scope: "signature impersonation", iat: 1_800_000_000, exp: 1_800_003_600 });
    const verify = createVerify("RSA-SHA256");
    verify.update(`${header}.${claims}`);
    expect(verify.verify(publicKey, Buffer.from(signature, "base64url"))).toBe(true);
  });

  it("uses the production auth host outside the demo environment", () => {
    expect(authHost("https://na3.docusign.net")).toBe("account.docusign.com");
  });

  it("caches the token until shortly before it expires", async () => {
    const { fn, calls } = fakeFetch();
    let now = 1_000_000;
    await accessToken(config, { fetch: fn, now: () => now });
    await accessToken(config, { fetch: fn, now: () => now });
    expect(calls).toHaveLength(1);
    now += 3_600_000;
    await accessToken(config, { fetch: fn, now: () => now });
    expect(calls).toHaveLength(2);
  });
});

describe("envelopes", () => {
  beforeEach(() => resetDocuSignToken());
  const signer = { name: "Rosa Lead", email: "rosa@example.org", clientUserId: "party-1:person-1" };

  it("puts one document per agreement and subject in one envelope, with DocuSign reminders off", () => {
    const body = envelopeBody(config, {
      signer,
      emailSubject: "Volunteer agreement",
      customFields: { party_id: "party-1" },
      documents: [
        { type: "general", subjectName: "Rosa Lead", subjectIsMinor: false },
        { type: "general", subjectName: "Mia Lead", subjectIsMinor: true },
        { type: "serving_hope_addendum", subjectName: "Rosa Lead", subjectIsMinor: false },
      ],
    });
    expect(body.compositeTemplates.map((c) => c.serverTemplates[0].templateId)).toEqual(["tpl-general", "tpl-general", "tpl-addendum"]);
    expect(body.compositeTemplates[1].inlineTemplates[0].recipients.signers[0].tabs.textTabs).toEqual([
      { tabLabel: "volunteer_name", value: "Mia Lead", locked: "true" },
      { tabLabel: "signing_as", value: "Parent or guardian", locked: "true" },
    ]);
    expect(body.compositeTemplates[0].inlineTemplates[0].recipients.signers[0].clientUserId).toBe("party-1:person-1");
    expect(body.notification.reminders.reminderEnabled).toBe("false");
    expect(body.customFields.textCustomFields).toEqual([{ name: "party_id", value: "party-1", show: "false" }]);
  });

  it("creates the envelope and a fresh signing view", async () => {
    const { fn, calls } = fakeFetch();
    const deps = { fetch: fn, now: () => 1_000_000 };
    const id = await createEnvelope(config, { signer, emailSubject: "x", customFields: {}, documents: [{ type: "general", subjectName: "Rosa Lead", subjectIsMinor: false }] }, deps);
    expect(id).toBe("env-1");
    expect(await recipientView(config, id, signer, "https://thesourceofhope.org/?action=volunteer&step=done", deps)).toBe("https://demo.docusign.net/sign/xyz");
    expect(calls[1].url).toBe("https://demo.docusign.net/restapi/v2.1/accounts/acct/envelopes");
    expect((calls[1].init.headers as Record<string, string>).Authorization).toBe("Bearer at");
    expect(JSON.parse(String(calls[2].init.body))).toMatchObject({ clientUserId: "party-1:person-1", authenticationMethod: "email" });
  });
});

describe("Connect events", () => {
  it("maps envelope events to agreement statuses and ignores the rest", () => {
    expect(agreementStatusFor({ event: "envelope-completed" })).toBe("completed");
    expect(agreementStatusFor({ event: "envelope-declined" })).toBe("declined");
    expect(agreementStatusFor({ event: "recipient-viewed" })).toBeNull();
  });
});
