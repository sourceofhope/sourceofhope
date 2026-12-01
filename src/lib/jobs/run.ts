import "server-only";
import { ORGANIZATION } from "@/content/organization";
import type { Json } from "@/lib/db/types";
import { db } from "@/lib/db/client";
import { sendEmail } from "@/lib/email/send";
import { JobFailedEmail } from "@/lib/email/templates/job-failed";
import { env } from "@/lib/env.server";
import { createLogger } from "@/lib/platform/log";

/*
 * Scheduled jobs (02 §11): each run is recorded in job_runs with a summary,
 * and a failure emails staff. Jobs themselves are idempotent, so a retried
 * or overlapping run never repeats an action.
 */

const log = createLogger("jobs");

export async function runJob<T extends Record<string, unknown>>(job: string, fn: () => Promise<T>): Promise<{ ok: true; summary: T } | { ok: false; error: string }> {
  const { data: run } = await db().from("job_runs").insert({ job }).select("id").single();
  try {
    const summary = await fn();
    if (run) await db().from("job_runs").update({ status: "succeeded", finished_at: new Date().toISOString(), summary: summary as unknown as Json }).eq("id", run.id);
    return { ok: true, summary };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log.error("job failed", { job, error: message });
    if (run) await db().from("job_runs").update({ status: "failed", finished_at: new Date().toISOString(), summary: { error: message.slice(0, 500) } }).eq("id", run.id);
    try {
      await sendEmail({ to: env().STAFF_EMAIL_INQUIRIES ?? ORGANIZATION.email.display, subject: `Scheduled job failed: ${job}`, tag: "job-failed", body: JobFailedEmail({ job, error: message.slice(0, 500) }) });
    } catch (alertError) {
      log.error("job alert failed", { job, error: alertError });
    }
    return { ok: false, error: message };
  }
}
