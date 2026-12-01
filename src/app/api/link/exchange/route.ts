import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db/client";
import { env } from "@/lib/env.server";
import { postgresGivingRepo } from "@/lib/giving/repo";
import { stripe } from "@/lib/giving/stripe";
import { hubSearch } from "@/lib/hub-url";
import { encodeLinkSession, LINK_COOKIE, LINK_SESSION_SECONDS, linkSecret } from "@/lib/links/session";
import { redeemLink } from "@/lib/links/tokens";
import { createLogger } from "@/lib/platform/log";
import { RATE_LIMITS } from "@/lib/platform/rate-limit";
import { limited, unavailable } from "../../give/guard";

const log = createLogger("link.exchange");

/**
 * POST /api/link/exchange — trade an emailed link's token for where it
 * leads (02 §5.5). Rate-limited; tokens are single-purpose and expire.
 * Volunteer links open their Hub step with a short session cookie; a
 * monthly gift's manage link opens Stripe's Customer Portal.
 */
export async function POST(request: Request) {
  if (!isDatabaseConfigured()) return unavailable();
  const tooMany = await limited(request, RATE_LIMITS.linkExchange);
  if (tooMany) return tooMany;
  const body = (await request.json().catch(() => null)) as { token?: unknown } | null;
  const token = typeof body?.token === "string" ? body.token : "";
  try {
    const link = await redeemLink(token);
    if (!link) return NextResponse.json({ error: "expired" }, { status: 410 });
    const site = env().NEXT_PUBLIC_SITE_URL ?? new URL(request.url).origin;

    if (link.purpose === "subscription_manage") {
      const subscription = await postgresGivingRepo().findSubscriptionById(link.subjectId);
      if (!subscription?.provider_customer_ref) return NextResponse.json({ error: "expired" }, { status: 410 });
      const session = await stripe().billingPortal.sessions.create({ customer: subscription.provider_customer_ref, return_url: `${site}/` });
      return NextResponse.json({ redirect: session.url });
    }

    // Volunteer links: a two-hour session cookie scoped to this subject, then the Hub step (02 §5.5).
    const step = link.purpose === "sign" ? "sign" : link.purpose;
    const value = encodeLinkSession(
      { linkId: link.id, purpose: link.purpose, subjectType: link.subjectType, subjectId: link.subjectId, expiresAt: Date.now() + LINK_SESSION_SECONDS * 1000 },
      linkSecret(env()),
    );
    const response = NextResponse.json({ redirect: `/${hubSearch({ action: "volunteer", step: step as "manage" })}` });
    response.cookies.set(LINK_COOKIE, value, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: LINK_SESSION_SECONDS });
    return response;
  } catch (error) {
    log.error("link exchange failed", { error });
    return NextResponse.json({ error: "failed" }, { status: 502 });
  }
}
