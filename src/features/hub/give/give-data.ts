"use client";

import type { GiveContent } from "@/lib/content/loaders";
import { useHub } from "../hub-context";
import { useHubData } from "../use-hub-data";

export type GiveData = GiveContent & {
  payments: { stripeKey: string | null; paypalClientId: string | null };
  /** Whether inquiries can be stored (the database is configured). */
  inquiries: boolean;
};

export function useGiveData() {
  const { lang } = useHub();
  return useHubData<GiveData>(`/api/hub/give?lang=${lang}`);
}

/** The JSON a submission sends; never includes a total (the server computes it). */
export async function postJson<T>(url: string, body: unknown): Promise<{ ok: true; data: T } | { ok: false; status: number }> {
  try {
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!response.ok) return { ok: false, status: response.status };
    return { ok: true, data: (await response.json()) as T };
  } catch {
    return { ok: false, status: 0 };
  }
}
