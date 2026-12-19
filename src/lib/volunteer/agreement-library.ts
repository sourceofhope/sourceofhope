import "server-only";
import { cache } from "react";
import { db } from "@/lib/db/client";
import { env } from "@/lib/env.server";
import type { AgreementType } from "./agreements";

/*
 * The agreement library (design review 2026-12-12): the organization's
 * DocuSign templates that events can require. Template ids stored here win;
 * until staff set one, the DOCUSIGN_TEMPLATES setting still supplies the
 * two original agreements' ids ("general", "serving_hope_addendum", and
 * "general_minor" for minors).
 */

export type AgreementTemplate = {
  id: string;
  key: AgreementType;
  name: string;
  docusignTemplateId: string | null;
  minorTemplateId: string | null;
  validMonths: number;
  alwaysRequired: boolean;
  active: boolean;
};

const COLUMNS = "id, key, name, docusign_template_id, minor_template_id, valid_months, always_required, active";

/** Every entry, the always-required ones first. Cached per request. */
export const listAgreementTemplates = cache(async (): Promise<AgreementTemplate[]> => {
  const { data, error } = await db().from("agreement_templates").select(COLUMNS).order("always_required", { ascending: false }).order("name");
  if (error) throw new Error(`agreement library: ${error.message}`);
  return (data ?? []).map((row) => ({
    id: row.id,
    key: row.key,
    name: row.name,
    docusignTemplateId: row.docusign_template_id,
    minorTemplateId: row.minor_template_id,
    validMonths: row.valid_months,
    alwaysRequired: row.always_required,
    active: row.active,
  }));
});

/** What the policy functions need: who always signs, and how long each agreement lasts. */
export async function agreementPolicy(): Promise<{ always: AgreementType[]; validMonths: (key: AgreementType) => number; name: (key: AgreementType) => string }> {
  const entries = await listAgreementTemplates();
  const byKey = new Map(entries.map((e) => [e.key, e]));
  return {
    always: entries.filter((e) => e.alwaysRequired && e.active).map((e) => e.key),
    validMonths: (key) => byKey.get(key)?.validMonths ?? 12,
    name: (key) => byKey.get(key)?.name ?? key,
  };
}

/** DocuSign template ids by agreement key, for adults and for minors, falling back to DOCUSIGN_TEMPLATES. */
export async function templateIds(): Promise<{ adult: Record<AgreementType, string>; minor: Record<AgreementType, string> }> {
  let fallback: Record<string, string> = {};
  try {
    fallback = env().DOCUSIGN_TEMPLATES ? (JSON.parse(env().DOCUSIGN_TEMPLATES!) as Record<string, string>) : {};
  } catch {
    fallback = {};
  }
  const adult: Record<AgreementType, string> = {};
  const minor: Record<AgreementType, string> = {};
  for (const entry of await listAgreementTemplates()) {
    const id = entry.docusignTemplateId ?? fallback[entry.key];
    if (id) adult[entry.key] = id;
    const minorId = entry.minorTemplateId ?? fallback[`${entry.key}_minor`];
    if (minorId) minor[entry.key] = minorId;
  }
  return { adult, minor };
}
