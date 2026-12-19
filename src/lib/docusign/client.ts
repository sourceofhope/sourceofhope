import { createSign } from "node:crypto";

/*
 * DocuSign eSignature (slice 6.3, 02 §6). JWT grant for the API user, one
 * envelope per signer per session holding their own agreement, one per
 * minor they sign for, and any addenda; embedded signing via a recipient
 * view. Reminders are ours, so DocuSign's own are turned off. Pure HTTP with
 * an injectable fetch and clock so it's testable without an account.
 */

export type DocuSignConfig = {
  integrationKey: string;
  userId: string;
  accountId: string;
  privateKey: string;
  /** API base, e.g. https://demo.docusign.net. */
  baseUri: string;
  /** DocuSign template ids by agreement key (the agreement library). */
  templates: Record<string, string>;
  /** A minor's version of an agreement, where there is one. */
  minorTemplates?: Record<string, string>;
};

export type Deps = { fetch: typeof fetch; now: () => number };
const defaultDeps: Deps = { fetch: (...args) => fetch(...args), now: () => Date.now() };

export class DocuSignError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "DocuSignError";
  }
}

/** account-d.docusign.com for the demo environment, account.docusign.com otherwise. */
export function authHost(baseUri: string): string {
  return baseUri.includes("demo.docusign.net") ? "account-d.docusign.com" : "account.docusign.com";
}

const b64url = (value: string | Buffer) => Buffer.from(value).toString("base64url");

/** The signed JWT assertion DocuSign's JWT grant expects (RS256). */
export function jwtAssertion(config: DocuSignConfig, nowMs: number): string {
  const iat = Math.floor(nowMs / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({ iss: config.integrationKey, sub: config.userId, aud: authHost(config.baseUri), iat, exp: iat + 3600, scope: "signature impersonation" }));
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  return `${header}.${claims}.${b64url(signer.sign(config.privateKey.replace(/\\n/g, "\n")))}`;
}

let cached: { token: string; expiresAt: number; key: string } | null = null;

export async function accessToken(config: DocuSignConfig, deps: Deps = defaultDeps): Promise<string> {
  const key = `${config.integrationKey}:${config.userId}`;
  if (cached && cached.key === key && cached.expiresAt > deps.now() + 60_000) return cached.token;
  const response = await deps.fetch(`https://${authHost(config.baseUri)}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwtAssertion(config, deps.now()) }),
    cache: "no-store",
  });
  if (!response.ok) throw new DocuSignError(`DocuSign token ${response.status}`, response.status);
  const data = (await response.json()) as { access_token: string; expires_in: number };
  cached = { token: data.access_token, expiresAt: deps.now() + data.expires_in * 1000, key };
  return data.access_token;
}

export function resetDocuSignToken() {
  cached = null;
}

async function api<T>(config: DocuSignConfig, path: string, body: unknown, deps: Deps, method: "GET" | "POST" | "PUT" = "POST"): Promise<T> {
  const response = await deps.fetch(`${config.baseUri}/restapi/v2.1/accounts/${config.accountId}${path}`, {
    method,
    headers: { Authorization: `Bearer ${await accessToken(config, deps)}`, "Content-Type": "application/json" },
    body: method === "GET" ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  if (!response.ok) {
    let detail = "";
    try {
      detail = ((await response.json()) as { message?: string }).message ?? "";
    } catch {
      // Status alone.
    }
    throw new DocuSignError(`DocuSign ${response.status}${detail ? `: ${detail}` : ""}`, response.status);
  }
  return (await response.json()) as T;
}

/** One document in the envelope: an agreement type for one subject (the signer, or a minor they sign for). */
export type EnvelopeDocument = { type: string; subjectName: string; subjectIsMinor: boolean };

/** The template one document uses: the minor's version when there is one and the subject is a minor. */
export function templateFor(config: DocuSignConfig, doc: Pick<EnvelopeDocument, "type" | "subjectIsMinor">): string | undefined {
  return (doc.subjectIsMinor ? config.minorTemplates?.[doc.type] : undefined) ?? config.templates[doc.type];
}

export type EnvelopeRequest = {
  signer: { name: string; email: string; clientUserId: string };
  documents: EnvelopeDocument[];
  /** Our ids, echoed back by Connect so the webhook can find the agreements. */
  customFields: Record<string, string>;
  emailSubject: string;
};

export function envelopeBody(config: DocuSignConfig, request: EnvelopeRequest) {
  return {
    status: "sent",
    emailSubject: request.emailSubject,
    // Our reminders run the schedule (02 §5.4); DocuSign's are off.
    notification: { useAccountDefaults: "false", reminders: { reminderEnabled: "false" }, expirations: { expireEnabled: "false" } },
    customFields: { textCustomFields: Object.entries(request.customFields).map(([name, value]) => ({ name, value, show: "false" })) },
    compositeTemplates: request.documents.map((doc, index) => {
      const templateId = templateFor(config, doc);
      if (!templateId) throw new DocuSignError(`No template for ${doc.type}`, 0);
      return {
        compositeTemplateId: String(index + 1),
        serverTemplates: [{ sequence: "1", templateId }],
        inlineTemplates: [
          {
            sequence: "2",
            recipients: {
              signers: [
                {
                  recipientId: "1",
                  roleName: "Signer",
                  name: request.signer.name,
                  email: request.signer.email,
                  clientUserId: request.signer.clientUserId,
                  tabs: {
                    textTabs: [
                      { tabLabel: "volunteer_name", value: doc.subjectName, locked: "true" },
                      { tabLabel: "signing_as", value: doc.subjectIsMinor ? "Parent or guardian" : "Volunteer", locked: "true" },
                    ],
                  },
                },
              ],
            },
          },
        ],
      };
    }),
  };
}

export async function createEnvelope(config: DocuSignConfig, request: EnvelopeRequest, deps: Deps = defaultDeps): Promise<string> {
  const result = await api<{ envelopeId: string }>(config, "/envelopes", envelopeBody(config, request), deps);
  return result.envelopeId;
}

/** The account's templates, by name, for the agreement library (design review 2026-12-12). */
export async function listTemplates(config: DocuSignConfig, deps: Deps = defaultDeps): Promise<{ id: string; name: string }[]> {
  const result = await api<{ envelopeTemplates?: { templateId: string; name: string }[] }>(config, "/templates?count=200&order_by=name", null, deps, "GET");
  return (result.envelopeTemplates ?? []).map((t) => ({ id: t.templateId, name: t.name }));
}

/** A fresh embedded-signing URL; never stored or emailed (02 §5.5). */
export async function recipientView(config: DocuSignConfig, envelopeId: string, signer: EnvelopeRequest["signer"], returnUrl: string, deps: Deps = defaultDeps): Promise<string> {
  const result = await api<{ url: string }>(
    config,
    `/envelopes/${encodeURIComponent(envelopeId)}/views/recipient`,
    { authenticationMethod: "email", clientUserId: signer.clientUserId, email: signer.email, userName: signer.name, returnUrl },
    deps,
  );
  return result.url;
}

/** Void an unsigned envelope at the cutoff (02 §5.4). Voiding an already-voided one is harmless. */
export async function voidEnvelope(config: DocuSignConfig, envelopeId: string, reason: string, deps: Deps = defaultDeps): Promise<void> {
  try {
    await api(config, `/envelopes/${encodeURIComponent(envelopeId)}`, { status: "voided", voidedReason: reason }, deps, "PUT");
  } catch (error) {
    // DocuSign refuses to void an envelope that is already voided or completed; that's the state we want anyway.
    if (error instanceof DocuSignError && error.status === 400) return;
    throw error;
  }
}

/** Connect's JSON payload, the parts we read. */
export type ConnectEvent = {
  event: string;
  generatedDateTime?: string;
  data?: { envelopeId?: string; envelopeSummary?: { status?: string; completedDateTime?: string; customFields?: { textCustomFields?: { name: string; value: string }[] } } };
};

/** Map a Connect event to our agreement status (02 §5.2), or null to ignore it. */
export function agreementStatusFor(event: ConnectEvent): "sent" | "delivered" | "completed" | "declined" | "voided" | null {
  switch (event.event) {
    case "envelope-sent":
      return "sent";
    case "envelope-delivered":
      return "delivered";
    case "envelope-completed":
      return "completed";
    case "envelope-declined":
      return "declined";
    case "envelope-voided":
      return "voided";
    default:
      return null;
  }
}
