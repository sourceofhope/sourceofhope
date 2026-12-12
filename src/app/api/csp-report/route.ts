import { createLogger } from "@/lib/platform/log";
import { summarizeCspReports } from "@/lib/security/csp-report";

/*
 * POST /api/csp-report — where browsers send Content Security Policy
 * violations (slice 8.1). Log-only: the directive, the blocked origin and
 * the page's path; never query strings, full URLs or script samples. A
 * per-instance cap keeps a flood from filling the logs.
 */

const log = createLogger("csp");
const MAX_BYTES = 16_384;
const PER_MINUTE = 60;
let budget = { start: 0, count: 0 };

export async function POST(request: Request) {
  const now = Date.now();
  if (now - budget.start > 60_000) budget = { start: now, count: 0 };
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_BYTES || budget.count >= PER_MINUTE) return new Response(null, { status: 204 });

  const text = (await request.text()).slice(0, MAX_BYTES);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }
  for (const report of summarizeCspReports(body).slice(0, 10)) {
    budget.count += 1;
    log.warn("csp violation", report);
  }
  return new Response(null, { status: 204 });
}
