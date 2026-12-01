import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth/guard";
import { canUploadImages, IMAGE_TYPES, MAX_IMAGE_BYTES, uploadEventImage } from "@/lib/events/image-upload";
import { PermissionError } from "@/lib/permissions";
import { createLogger } from "@/lib/platform/log";

const log = createLogger("staff.events.image");

/** POST /api/staff/events/image — upload an event photo to Sanity (events.manage). */
export async function POST(request: Request) {
  try {
    await requirePermission("events.manage");
  } catch (error) {
    if (error instanceof PermissionError) return NextResponse.json({ error: "denied" }, { status: error.status });
    throw error;
  }
  if (!canUploadImages()) return NextResponse.json({ error: "not_connected" }, { status: 503 });
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "invalid" }, { status: 400 });
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) return NextResponse.json({ error: "type" }, { status: 400 });
  if (file.size > MAX_IMAGE_BYTES) return NextResponse.json({ error: "size" }, { status: 400 });
  try {
    return NextResponse.json(await uploadEventImage(file));
  } catch (error) {
    log.error("image upload failed", { error });
    return NextResponse.json({ error: "failed" }, { status: 502 });
  }
}
