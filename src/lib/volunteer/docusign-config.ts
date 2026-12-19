import "server-only";
import { env } from "@/lib/env.server";

/**
 * DocuSign is connected when the JWT app and account are set (slice 6.3).
 * Which templates to use comes from the agreement library (design review
 * 2026-12-12), with DOCUSIGN_TEMPLATES as the fallback for the originals.
 */
export function isDocuSignConfigured(): boolean {
  const e = env();
  return Boolean(e.DOCUSIGN_INTEGRATION_KEY && e.DOCUSIGN_USER_ID && e.DOCUSIGN_ACCOUNT_ID && e.DOCUSIGN_PRIVATE_KEY && e.DOCUSIGN_BASE_URI);
}
