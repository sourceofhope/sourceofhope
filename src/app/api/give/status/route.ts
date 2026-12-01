import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db/client";
import { giftStatus } from "@/lib/giving/status";
import { RATE_LIMITS } from "@/lib/platform/rate-limit";
import { limited, unavailable } from "../guard";

/**
 * GET /api/give/status?ref= — the thank-you step's lookup (02 §3). Returns
 * the amount, type, status and a masked email, and nothing else.
 */
export async function GET(request: Request) {
  if (!isDatabaseConfigured()) return unavailable();
  const tooMany = await limited(request, RATE_LIMITS.statusLookup);
  if (tooMany) return tooMany;
  const ref = new URL(request.url).searchParams.get("ref") ?? "";
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(ref)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const status = await giftStatus(ref);
  if (!status) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json(status, { headers: { "Cache-Control": "no-store" } });
}
