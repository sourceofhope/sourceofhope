import "server-only";
import { env } from "@/lib/env.server";

/** DocuSign is connected when the JWT app, account and agreement templates are all set (slice 6.3). */
export function isDocuSignConfigured(): boolean {
  const e = env();
  return Boolean(e.DOCUSIGN_INTEGRATION_KEY && e.DOCUSIGN_USER_ID && e.DOCUSIGN_ACCOUNT_ID && e.DOCUSIGN_PRIVATE_KEY && e.DOCUSIGN_BASE_URI && e.DOCUSIGN_TEMPLATES);
}
