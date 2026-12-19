"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { saveAgreement, type AgreementResult } from "./agreement-actions";

export type AgreementValues = {
  id: string | null;
  name: string;
  docusignTemplateId: string;
  minorTemplateId: string;
  validMonths: number;
  alwaysRequired: boolean;
  active: boolean;
};

export const NEW_AGREEMENT: AgreementValues = { id: null, name: "", docusignTemplateId: "", minorTemplateId: "", validMonths: 12, alwaysRequired: false, active: true };

/**
 * Add or edit one agreement in the library (design review 2026-12-12).
 * With DocuSign connected, templates are picked from the account by name;
 * without it, a template id can be typed in.
 */
export function AgreementForm({ initial, templates, onDone }: { initial: AgreementValues; templates: { id: string; name: string }[] | null; onDone?: () => void }) {
  const t = useTranslations("Staff.toolbox.agreements");
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [result, setResult] = useState<AgreementResult | null>(null);
  const [pending, start] = useTransition();
  const set = <K extends keyof AgreementValues>(key: K, value: AgreementValues[K]) => setValues((v) => ({ ...v, [key]: value }));
  const options = templates ? [{ value: "", label: t("noTemplate") }, ...templates.map((tpl) => ({ value: tpl.id, label: tpl.name }))] : null;

  const templateField = (key: "docusignTemplateId" | "minorTemplateId", label: string, description: string) =>
    options ? (
      <Select label={label} description={description} name={key} options={options} value={values[key]} onValueChange={(v) => set(key, v ?? "")} />
    ) : (
      <Field label={label} description={t("idHint")}>
        <Input name={key} value={values[key]} onChange={(e) => set(key, e.currentTarget.value)} autoComplete="off" spellCheck={false} />
      </Field>
    );

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        start(async () => {
          const next = await saveAgreement(values);
          setResult(next);
          if (next.ok) {
            toast.success(values.id ? t("saved", { name: values.name }) : t("added", { name: values.name }));
            if (!values.id) setValues(NEW_AGREEMENT);
            onDone?.();
            router.refresh();
          }
        });
      }}
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Field label={t("name")}>
          <Input name="name" value={values.name} onChange={(e) => set("name", e.currentTarget.value)} required maxLength={120} autoComplete="off" />
        </Field>
        <Field label={t("validMonths")} description={t("validHint")}>
          <Input name="validMonths" type="number" inputMode="numeric" min={1} max={60} value={String(values.validMonths)} onChange={(e) => set("validMonths", Number(e.currentTarget.value))} required />
        </Field>
        {templateField("docusignTemplateId", t("template"), t("templateHint"))}
        {templateField("minorTemplateId", t("minorTemplate"), t("minorHint"))}
      </div>
      <Checkbox label={t("alwaysRequired")} description={t("alwaysHint")} checked={values.alwaysRequired} onCheckedChange={(on) => set("alwaysRequired", on === true)} />
      {values.id ? <Checkbox label={t("active")} description={t("activeHint")} checked={values.active} onCheckedChange={(on) => set("active", on === true)} /> : null}
      {result && !result.ok ? <Alert tone="danger">{t(`errors.${result.error}`)}</Alert> : null}
      <div>
        <Button type="submit" loading={pending}>
          {values.id ? t("save") : t("add")}
        </Button>
      </div>
    </form>
  );
}
