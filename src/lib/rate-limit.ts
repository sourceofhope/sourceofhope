import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db/client";
import { postgresRateLimitStore } from "@/lib/db/platform";
import { callerIdFrom, checkRateLimit, type RateLimitRule } from "@/lib/platform/rate-limit";

/**
 * Route guard on the shared rate-limit store (02 §8.1): a 429 when the
 * caller is over the rule's limit, else null. Counts live in Postgres, so
 * every instance sees the same numbers. Rules are in RATE_LIMITS.
 */
export async function rateLimited(request: Request, rule: RateLimitRule): Promise<NextResponse | null> {
  if (!isDatabaseConfigured()) return null;
  const result = await checkRateLimit(postgresRateLimitStore(), rule, callerIdFrom(request.headers));
  if (result.allowed) return null;
  return NextResponse.json({ error: "too_many" }, { status: 429, headers: { "Retry-After": String(result.retryAfterSeconds) } });
}
