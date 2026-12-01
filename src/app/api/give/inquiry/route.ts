import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db/client";
import { inquirySchema } from "@/lib/giving/inquiry";
import { createInquiry } from "@/lib/giving/inquiry.server";
import { createLogger } from "@/lib/platform/log";
import { RATE_LIMITS } from "@/lib/platform/rate-limit";
import { limited, unavailable } from "../guard";

const log = createLogger("give.inquiry");

/** POST /api/give/inquiry — planned-giving and sponsor inquiries: stored, staff notified, rate-limited. */
export async function POST(request: Request) {
  if (!isDatabaseConfigured()) return unavailable();
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  // A filled honeypot is a bot: answer as if it worked, store nothing.
  if (body && typeof body.website === "string" && body.website.length > 0) return NextResponse.json({ ok: true });
  const tooMany = await limited(request, RATE_LIMITS.inquiry);
  if (tooMany) return tooMany;
  const parsed = inquirySchema.safeParse(body);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) fields[String(issue.path[0])] ??= issue.message;
    return NextResponse.json({ error: "invalid", fields }, { status: 400 });
  }
  try {
    await createInquiry(parsed.data);
    return NextResponse.json({ ok: true });
  } catch (error) {
    log.error("inquiry failed", { error });
    return NextResponse.json({ error: "failed" }, { status: 502 });
  }
}
