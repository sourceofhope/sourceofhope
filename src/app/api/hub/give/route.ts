import { NextResponse } from "next/server";
import { getGiveContent } from "@/lib/content/loaders";
import { isDatabaseConfigured } from "@/lib/db/client";
import { env } from "@/lib/env.server";
import { isStripeConfigured } from "@/lib/giving/stripe";
import { HUB_CACHE, hubLang } from "../lang";

/** GET /api/hub/give — what the Give flows show, and which payment methods are available (spec §9.7). */
export async function GET(request: Request) {
  const content = await getGiveContent(hubLang(request));
  const ready = isDatabaseConfigured();
  const { NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY, NEXT_PUBLIC_PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET } = env();
  return NextResponse.json(
    {
      ...content,
      payments: {
        stripeKey: ready && isStripeConfigured() ? NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY : null,
        paypalClientId: ready && NEXT_PUBLIC_PAYPAL_CLIENT_ID && PAYPAL_CLIENT_SECRET ? NEXT_PUBLIC_PAYPAL_CLIENT_ID : null,
      },
      inquiries: ready,
    },
    { headers: HUB_CACHE },
  );
}
