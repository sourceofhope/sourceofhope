import "server-only";
import { db } from "@/lib/db/client";

/*
 * The retention job (02 §8.3, slice 8.1): clears personal fields once their
 * period ends, keeping rows for counts. The rules live in the database
 * (apply_retention, tested in supabase/tests/11_retention.test.sql) so they
 * run in one transaction.
 */
export async function runRetention(): Promise<Record<string, unknown>> {
  const { data, error } = await db().rpc("apply_retention");
  if (error) throw new Error(`retention: ${error.message}`);
  return (data ?? {}) as Record<string, unknown>;
}
