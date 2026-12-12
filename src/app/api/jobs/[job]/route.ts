import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db/client";
import { env } from "@/lib/env.server";
import { runReconcile } from "@/lib/giving/reconcile";
import { runRetention } from "@/lib/jobs/retention";
import { runJob } from "@/lib/jobs/run";
import { runEventbriteCapacity, runEventbriteIntake } from "@/lib/volunteer/intake";
import { purgeExpiredExports } from "@/lib/volunteer/exports";
import { runCutoff, runReminders } from "@/lib/volunteer/jobs";

/*
 * GET /api/jobs/:job — scheduled jobs (02 §11), called with
 * `Authorization: Bearer <CRON_SECRET>`. Each run is recorded in job_runs.
 * exports-purge deletes roster exports after 30 days (02 §8.3).
 * reconcile-payments flags differences from Stripe and PayPal (slice 7.5).
 * retention clears personal fields once their period ends (02 §8.3).
 *
 * Vercel Hobby runs a cron at most once a day, so vercel.json schedules
 * only `daily`, which runs every job in turn. Each job still has its own
 * URL, so any scheduler that sends the secret can run them more often.
 * Once a day is safe because the rules don't depend on the job: sign-ups
 * and links close at the cutoff in the database and the API, and the job
 * only tidies up after it.
 */

// Within every Vercel plan's limit.
export const maxDuration = 60;

const JOBS: Record<string, () => Promise<Record<string, unknown>>> = {
  cutoff: () => runCutoff(),
  reminders: () => runReminders(),
  "eventbrite-intake": () => runEventbriteIntake(),
  "eventbrite-capacity": () => runEventbriteCapacity(),
  "exports-purge": () => purgeExpiredExports(),
  "reconcile-payments": () => runReconcile(),
  retention: () => runRetention(),
};

/** The daily run: import RSVPs first so they're counted, resync capacity after any removals. */
const DAILY = ["eventbrite-intake", "cutoff", "reminders", "eventbrite-capacity", "exports-purge", "reconcile-payments", "retention"] as const;

function authorized(request: Request): boolean {
  const secret = env().CRON_SECRET;
  const given = request.headers.get("authorization") ?? "";
  if (!secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(given);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function GET(request: Request, { params }: RouteContext<"/api/jobs/[job]">) {
  if (!authorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { job } = await params;
  if (job === "daily") {
    if (!isDatabaseConfigured()) return NextResponse.json({ error: "unavailable" }, { status: 503 });
    // Each job is recorded on its own; one failing doesn't stop the rest.
    const results: Record<string, Awaited<ReturnType<typeof runJob>>> = {};
    for (const name of DAILY) results[name] = await runJob(name, JOBS[name]);
    const ok = Object.values(results).every((r) => r.ok);
    return NextResponse.json({ ok, results }, { status: ok ? 200 : 500 });
  }
  const run = JOBS[job];
  if (!run) return NextResponse.json({ error: "unknown_job" }, { status: 404 });
  if (!isDatabaseConfigured()) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const result = await runJob(job, run);
  return NextResponse.json(result, { status: result.ok ? 200 : 500 });
}
