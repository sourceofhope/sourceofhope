"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { z } from "zod";
import { Alert } from "@/components/ui/alert";
import { Checkbox, ErrorSummary, Field, Input, Textarea, useZodForm } from "@/components/ui/field";
import { RadioCards } from "@/components/ui/radio-cards";
import { Select } from "@/components/ui/select";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { currentAttribution } from "@/lib/attribution";
import type { SponsorTier } from "@/content/giving";
import { ORGANIZATION } from "@/content/organization";
import { postJson } from "./give-data";

/*
 * The planned-giving and sponsor inquiry (slices 4.5, 4.6): a request for a
 * conversation. It never asks for estate documents, account numbers or
 * asset details (spec §9.7).
 */

const values = z
  .object({
    businessName: z.string().trim().max(80, "tooLong"),
    firstName: z.string().trim().min(1, "required").max(80, "tooLong"),
    lastName: z.string().trim().min(1, "required").max(80, "tooLong"),
    email: z.email("email"),
    phone: z
      .string()
      .trim()
      .max(30)
      .regex(/^[\d\s()+.-]*$/, "phone"),
    preferredContact: z.enum(["email", "phone"]),
    tierKey: z.string(),
    logoConsent: z.boolean(),
    message: z.string().trim().max(1000, "tooLong"),
    website: z.string(),
  })
  .superRefine((value, ctx) => {
    if (value.preferredContact === "phone" && value.phone.replace(/\D/g, "").length < 10) ctx.addIssue({ code: "custom", path: ["phone"], message: "phoneRequired" });
  });

type Values = z.output<typeof values>;
const FIELDS = ["businessName", "firstName", "lastName", "email", "phone", "message"] as const;

export function InquiryForm({ type, tiers = [], formId, onSent }: { type: "planned_giving" | "business_sponsor"; tiers?: SponsorTier[]; formId: string; onSent: () => void }) {
  const t = useTranslations("Hub.give.inquiry");
  const locale = useLocale();
  const business = type === "business_sponsor";
  const schema = useMemo(
    () => (business ? values.refine((v) => v.businessName.length > 0, { path: ["businessName"], message: "required" }) : values),
    [business],
  );
  const form = useZodForm(schema, {
    defaultValues: { businessName: "", firstName: "", lastName: "", email: "", phone: "", preferredContact: "email", tierKey: "", logoConsent: false, message: "", website: "" },
  });
  const [failure, setFailure] = useState<"failed" | "too_many" | null>(null);
  const errors = form.formState.errors;
  const message = (key?: string) => (key ? t(`errors.${key}` as "errors.required") : undefined);
  const summary = FIELDS.filter((name) => errors[name]?.message).map((name) => ({ fieldId: `${formId}-${name}`, message: `${t(`fields.${name}`)}: ${message(errors[name]?.message)}` }));
  const preferred = form.watch("preferredContact");

  return (
    <form
      id={formId}
      noValidate
      className="flex flex-col gap-4"
      onSubmit={form.handleSubmit(async (v: Values) => {
        setFailure(null);
        const body = {
          type,
          ...(business ? { businessName: v.businessName, logoConsent: v.logoConsent, ...(v.tierKey ? { tierKey: v.tierKey } : {}) } : {}),
          firstName: v.firstName,
          lastName: v.lastName,
          email: v.email,
          phone: v.phone,
          preferredContact: v.preferredContact,
          message: v.message,
          website: v.website,
          attribution: currentAttribution(),
          locale: locale.startsWith("es") ? "es" : "en",
        };
        const result = await postJson<{ ok: true }>("/api/give/inquiry", body);
        if (result.ok) return onSent();
        setFailure(result.status === 429 ? "too_many" : "failed");
      })}
    >
      {form.formState.submitCount > 0 && summary.length ? <ErrorSummary errors={summary} /> : null}
      {business ? (
        <Field label={t("fields.businessName")} error={message(errors.businessName?.message)}>
          <Input id={`${formId}-businessName`} autoComplete="organization" {...form.register("businessName")} />
        </Field>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("fields.firstName")} error={message(errors.firstName?.message)}>
          <Input id={`${formId}-firstName`} autoComplete="given-name" {...form.register("firstName")} />
        </Field>
        <Field label={t("fields.lastName")} error={message(errors.lastName?.message)}>
          <Input id={`${formId}-lastName`} autoComplete="family-name" {...form.register("lastName")} />
        </Field>
      </div>
      <Field label={t("fields.email")} error={message(errors.email?.message)}>
        <Input id={`${formId}-email`} type="email" autoComplete="email" {...form.register("email")} />
      </Field>
      <Field label={t("fields.phone")} optional={preferred !== "phone"} error={message(errors.phone?.message)}>
        <Input id={`${formId}-phone`} type="tel" autoComplete="tel" {...form.register("phone")} />
      </Field>
      <RadioCards
        label={t("fields.preferredContact")}
        layout="grid"
        options={[
          { value: "email", label: t("contactEmail") },
          { value: "phone", label: t("contactPhone") },
        ]}
        value={preferred}
        onValueChange={(value) => form.setValue("preferredContact", value as "email" | "phone")}
      />
      {business && tiers.length ? (
        <Select
          label={t("fields.tier")}
          optional
          options={[{ value: "", label: t("notSure") }, ...tiers.map((tier) => ({ value: tier.key, label: tier.name }))]}
          value={form.watch("tierKey")}
          onValueChange={(value) => form.setValue("tierKey", value ?? "")}
        />
      ) : null}
      <Field label={t("fields.message")} optional description={t(business ? "messageHintBusiness" : "messageHint")} error={message(errors.message?.message)}>
        <Textarea id={`${formId}-message`} rows={4} maxLength={1000} {...form.register("message")} />
      </Field>
      {business ? <Checkbox label={t("fields.logoConsent")} checked={form.watch("logoConsent")} onCheckedChange={(checked) => form.setValue("logoConsent", checked === true)} /> : null}
      <VisuallyHidden>
        <label>
          {t("fields.website")}
          <input type="text" tabIndex={-1} autoComplete="off" {...form.register("website")} />
        </label>
      </VisuallyHidden>
      {failure ? <Alert tone="danger">{failure === "too_many" ? t("tooMany") : t("failed", { phone: ORGANIZATION.phone.display })}</Alert> : null}
    </form>
  );
}
