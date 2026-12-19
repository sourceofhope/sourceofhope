"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth/guard";
import { db } from "@/lib/db/client";
import { PermissionError } from "@/lib/permissions";
import { createLogger } from "@/lib/platform/log";
import { agreementKey } from "@/lib/volunteer/agreement-key";

/* The agreement library's add and edit (design review 2026-12-12). agreements.manage; every change is audited. */

const log = createLogger("portal.agreements");

const templateId = z
  .string()
  .trim()
  .regex(/^[0-9A-Za-z-]{8,64}$/)
  .or(z.literal(""))
  .transform((v) => v || null);

const schema = z.object({
  id: z.uuid().nullable(),
  name: z.string().trim().min(1).max(120),
  docusignTemplateId: templateId,
  minorTemplateId: templateId,
  validMonths: z.number().int().min(1).max(60),
  alwaysRequired: z.boolean(),
  active: z.boolean(),
});

export type AgreementInput = z.input<typeof schema>;
export type AgreementResult = { ok: true } | { ok: false; error: "denied" | "invalid" | "failed" };

export async function saveAgreement(input: AgreementInput): Promise<AgreementResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { id, name, docusignTemplateId, minorTemplateId, validMonths, alwaysRequired, active } = parsed.data;
  const row = { name, docusign_template_id: docusignTemplateId, minor_template_id: minorTemplateId, valid_months: validMonths, always_required: alwaysRequired, active };
  try {
    const { staff } = await requirePermission("agreements.manage");
    if (id) {
      const { data: before } = await db().from("agreement_templates").select("key, name, docusign_template_id, minor_template_id, valid_months, always_required, active").eq("id", id).single();
      const { error } = await db().from("agreement_templates").update(row).eq("id", id);
      if (error) throw new Error(error.message);
      await audit({ actorStaffId: staff.id, action: "agreement_template.update", targetType: "agreement_template", targetId: id, before, after: row });
    } else {
      const { data: keys } = await db().from("agreement_templates").select("key");
      const key = agreementKey(name, (keys ?? []).map((k) => k.key));
      const { data: created, error } = await db()
        .from("agreement_templates")
        .insert({ ...row, key })
        .select("id")
        .single();
      if (error || !created) throw new Error(error?.message ?? "no row");
      await audit({ actorStaffId: staff.id, action: "agreement_template.create", targetType: "agreement_template", targetId: created.id, after: { key, ...row } });
    }
    revalidatePath("/staff/toolbox/agreements");
    revalidatePath("/staff/events", "layout");
    return { ok: true };
  } catch (error) {
    if (error instanceof PermissionError) return { ok: false, error: "denied" };
    log.error("save agreement failed", { error });
    return { ok: false, error: "failed" };
  }
}
