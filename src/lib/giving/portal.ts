import "server-only";
import { getGiveContent } from "@/lib/content/loaders";
import { env } from "@/lib/env.server";
import { tierLabel } from "./ops";

/* Small helpers for portal pages that show giving and sponsor details. */

/** Links go to Stripe's test dashboard unless the key is a live one. */
export function stripeTestMode(): boolean {
  const key = env().STRIPE_SECRET_KEY ?? "";
  return !/^(sk|rk)_live_/.test(key);
}

/** Sponsorship tier names from content, by key; an unknown key reads as words. */
export async function tierNamer(): Promise<(key: string) => string> {
  const names = new Map((await getGiveContent("en")).tiers.map((tier) => [tier.key, tier.name]));
  return (key) => names.get(key) ?? tierLabel(key);
}
