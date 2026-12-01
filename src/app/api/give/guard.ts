import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db/client";
import { postgresRateLimitStore } from "@/lib/db/platform";
import { callerIdFrom, checkRateLimit, type RateLimitRule } from "@/lib/platform/rate-limit";

/** 429 when the caller is over the rule's limit, else null. */
export async function limited(request: Request, rule: RateLimitRule): Promise<NextResponse | null> {
  if (!isDatabaseConfigured()) return null;
  const result = await checkRateLimit(postgresRateLimitStore(), rule, callerIdFrom(request.headers));
  if (result.allowed) return null;
  return NextResponse.json({ error: "too_many" }, { status: 429, headers: { "Retry-After": String(result.retryAfterSeconds) } });
}

export const unavailable = () => NextResponse.json({ error: "unavailable" }, { status: 503 });
