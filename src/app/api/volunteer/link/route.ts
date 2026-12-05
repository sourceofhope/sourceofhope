import { NextResponse } from "next/server";
import { z } from "zod";
import { isDatabaseConfigured } from "@/lib/db/client";
import { createLogger } from "@/lib/platform/log";
import { syncCapacityLater } from "@/lib/volunteer/intake";
import { cancelPeople, changeShifts, completeDetails, getLinkView, guardianConfirm, LinkFlowError } from "@/lib/volunteer/link-flows";
import { unavailable } from "../../give/guard";
import { linkSession } from "./session";

const log = createLogger("volunteer.link");

const name = z.string().trim().min(1).max(80);
const phone = z
  .string()
  .trim()
  .max(30)
  .regex(/^[\d\s()+.-]*$/);

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("complete"), firstName: name, lastName: name, phone, adult: z.boolean(), photoConsent: z.boolean() }),
  z.object({ action: z.literal("guardian"), firstName: name, lastName: name, phone, photoConsent: z.boolean() }),
  z.object({ action: z.literal("cancel"), registrationIds: z.array(z.uuid()).min(1).max(10) }),
  z.object({ action: z.literal("shifts"), registrationId: z.uuid(), shiftIds: z.array(z.uuid()).min(1).max(20) }),
]);

function fail(error: unknown) {
  if (error instanceof LinkFlowError) return NextResponse.json({ ok: false, error: error.code }, { status: error.code === "expired" ? 410 : 409 });
  log.error("link action failed", { error });
  return NextResponse.json({ ok: false, error: "failed" }, { status: 502 });
}

/** GET /api/volunteer/link — what this emailed link may see (slice 6.2). No cookie, no data. */
export async function GET() {
  if (!isDatabaseConfigured()) return unavailable();
  const session = await linkSession();
  if (!session) return NextResponse.json({ ok: false, error: "expired" }, { status: 404 });
  try {
    return NextResponse.json({ ok: true, view: await getLinkView(session) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return fail(error);
  }
}

/** POST /api/volunteer/link — confirm details, agree as guardian, cancel or change shifts. */
export async function POST(request: Request) {
  if (!isDatabaseConfigured()) return unavailable();
  const session = await linkSession();
  if (!session) return NextResponse.json({ ok: false, error: "expired" }, { status: 401 });
  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: "invalid" }, { status: 400 });
  const input = parsed.data;
  try {
    if (input.action === "complete") await completeDetails(session, input);
    else if (input.action === "guardian") await guardianConfirm(session, input);
    else if (input.action === "cancel") {
      const result = await cancelPeople(session, input.registrationIds);
      syncCapacityLater(session.subjectType === "party" ? { partyId: session.subjectId } : { registrationId: session.subjectId });
      return NextResponse.json({ ok: true, ...result });
    } else {
      await changeShifts(session, input.registrationId, input.shiftIds);
      syncCapacityLater({ registrationId: input.registrationId });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}
