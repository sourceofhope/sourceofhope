"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { isDatabaseConfigured } from "@/lib/db/client";
import { postgresRateLimitStore } from "@/lib/db/platform";
import { createLogger } from "@/lib/platform/log";
import { callerIdFrom, checkRateLimit, RATE_LIMITS } from "@/lib/platform/rate-limit";
import { addToNewsletter, isConstantContactConfigured } from "./constant-contact";

const log = createLogger("newsletter");

export type NewsletterResult = "subscribed" | "invalid" | "too_many" | "unavailable" | "failed";

/**
 * Newsletter sign-up (slice 4.7, spec §9.9): validate, drop honeypot
 * submissions silently, rate-limit, add to the Constant Contact list.
 * Failures return a retry message, never a false success.
 */
export async function subscribeToNewsletter(email: string, honeypot = ""): Promise<NewsletterResult> {
  if (honeypot) return "subscribed";
  const parsed = z.email().max(254).safeParse(email.trim());
  if (!parsed.success) return "invalid";
  if (!isConstantContactConfigured()) return "unavailable";
  if (isDatabaseConfigured()) {
    const limit = await checkRateLimit(postgresRateLimitStore(), RATE_LIMITS.newsletter, callerIdFrom(await headers()));
    if (!limit.allowed) return "too_many";
  }
  try {
    await addToNewsletter(parsed.data);
    return "subscribed";
  } catch (error) {
    log.error("newsletter sign-up failed", { error });
    return "failed";
  }
}
