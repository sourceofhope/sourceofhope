"use client";

import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Checkbox, ErrorSummary, Field, Input, useZodForm } from "@/components/ui/field";
import { RadioCards } from "@/components/ui/radio-cards";
import { formatMoney } from "@/i18n/format";
import type { AppLocale } from "@/i18n/locales";
import { currentAttribution } from "@/lib/attribution";
import { mealsFor } from "@/lib/giving/gift";
import type { HubState } from "@/lib/hub-url";
import { useHubDraft } from "../draft";
import { useHub } from "../hub-context";
import { HubActions, HubSheet, HubStep, HubTitle } from "../hub-frame";
import type { GiveData } from "./give-data";
import { StripePaymentStep } from "./gift-payment";
import { InquiryForm } from "./inquiry-form";

type GiveState = Extract<HubState, { action: "give" }>;

type BusinessDraft = { tierKey: string; businessName: string; firstName: string; lastName: string; email: string; phone: string; logoConsent: boolean; inquirySent: boolean };

const detailsSchema = z.object({
  businessName: z.string().trim().min(1, "required").max(80, "tooLong"),
  firstName: z.string().trim().min(1, "required").max(80, "tooLong"),
  lastName: z.string().trim().min(1, "required").max(80, "tooLong"),
  email: z.email("email"),
  phone: z
    .string()
    .trim()
    .max(30)
    .regex(/^[\d\s()+.-]*$/, "phone"),
  logoConsent: z.boolean(),
});

/** Give → As a business (spec §9.7): tiers → details → payment → done, or tiers → inquiry → done. */
export function BusinessFlow({ state, data }: { state: GiveState; data: GiveData }) {
  const t = useTranslations("Hub.give");
  const hub = useHub();
  const locale = useLocale() as AppLocale;
  const { draft, update } = useHubDraft<BusinessDraft>("give:business", {
    tierKey: "",
    businessName: "",
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    logoConsent: false,
    inquirySent: false,
  });
  const [tierError, setTierError] = useState(false);
  const tiers = data.tiers;
  const tier = tiers.find((x) => x.key === draft.tierKey) ?? null;
  const labels = useMemo(() => [t("steps.tier"), t("steps.business"), t("steps.payment")], [t]);
  const detailsOk = detailsSchema.safeParse(draft).success;

  // Normalize deep links (spec §9.3).
  const wanted = state.step ?? "tiers";
  const step =
    wanted === "inquiry" || (wanted === "tiers" && !tiers.length)
      ? tiers.length
        ? wanted
        : "inquiry"
      : wanted === "done"
        ? state.ref || draft.inquirySent
          ? "done"
          : "tiers"
        : wanted === "details" && !tier
          ? "tiers"
          : wanted === "payment" && (!tier || !detailsOk)
            ? tier
              ? "details"
              : "tiers"
            : wanted;
  useEffect(() => {
    if (step !== state.step) hub.replace({ ...state, step });
  }, [step, state, hub]);

  const form = useZodForm(detailsSchema, { defaultValues: { businessName: draft.businessName, firstName: draft.firstName, lastName: draft.lastName, email: draft.email, phone: draft.phone, logoConsent: draft.logoConsent } });

  if (step === "done") {
    return (
      <>
        <HubSheet>
          <HubTitle>{t("done.inquiryTitle")}</HubTitle>
          <p className="m-0 text-ink">{t("done.business")}</p>
        </HubSheet>
        <HubActions>
          <Button
            type="button"
            onClick={() => {
              update({ inquirySent: false });
              hub.close();
            }}
          >
            {t("done.close")}
          </Button>
        </HubActions>
      </>
    );
  }

  if (step === "inquiry") {
    return (
      <HubStep
        label={t("types.business.label")}
        parent={tiers.length ? { ...state, step: "tiers" } : { action: "give", type: "business" }}
        actions={
          <Button type="submit" form="business-inquiry">
            {t("inquiry.send")}
          </Button>
        }
      >
        <HubTitle intro={t("inquiry.businessIntro")}>{t("inquiry.businessTitle")}</HubTitle>
        <InquiryForm
          type="business_sponsor"
          tiers={tiers}
          formId="business-inquiry"
          onSent={() => {
            update({ inquirySent: true });
            void hub.complete({ ...state, step: "done" });
          }}
        />
      </HubStep>
    );
  }

  if (step === "payment" && tier) {
    const money = formatMoney(tier.monthlyAmount, locale);
    return (
      <StripePaymentStep
        sessionKey="sponsor"
        type="business"
        state={state}
        labels={labels}
        current={3}
        parent={{ ...state, step: "details" }}
        label={t("types.business.label")}
        summary={t("payment.summary.business", { amount: money, tier: tier.name, business: draft.businessName })}
        payLabel={t("payment.sponsor", { amount: money })}
        startUrl="/api/give/sponsor"
        body={{
          tierKey: tier.key,
          businessName: draft.businessName.trim(),
          firstName: draft.firstName.trim(),
          lastName: draft.lastName.trim(),
          email: draft.email.trim(),
          phone: draft.phone.trim(),
          logoConsent: draft.logoConsent,
          attribution: currentAttribution(),
          locale: locale.startsWith("es") ? "es" : "en",
        }}
        stripeKey={data.payments.stripeKey}
        billing={{ name: draft.businessName, email: draft.email }}
      />
    );
  }

  if (step === "details") {
    const errors = form.formState.errors;
    const message = (key?: string) => (key ? t(`errors.${key}` as "errors.required") : undefined);
    const summary = (["businessName", "firstName", "lastName", "email", "phone"] as const)
      .filter((name) => errors[name]?.message)
      .map((name) => ({ fieldId: `business-${name}`, message: `${t(`business.${name}`)}: ${message(errors[name]?.message)}` }));
    return (
      <HubStep
        label={t("types.business.label")}
        steps={labels}
        current={2}
        parent={{ ...state, step: "tiers" }}
        actions={
          <Button type="submit" form="business-details">
            {t("continue")}
          </Button>
        }
      >
        <HubTitle>{t("business.title")}</HubTitle>
        {form.formState.submitCount > 0 && summary.length ? <ErrorSummary errors={summary} /> : null}
        <form
          id="business-details"
          noValidate
          className="flex flex-col gap-4"
          onSubmit={form.handleSubmit((values) => {
            update(values);
            hub.push({ ...state, step: "payment" });
          })}
        >
          <Field label={t("business.businessName")} error={message(errors.businessName?.message)}>
            <Input id="business-businessName" autoComplete="organization" {...form.register("businessName")} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("business.firstName")} error={message(errors.firstName?.message)}>
              <Input id="business-firstName" autoComplete="given-name" {...form.register("firstName")} />
            </Field>
            <Field label={t("business.lastName")} error={message(errors.lastName?.message)}>
              <Input id="business-lastName" autoComplete="family-name" {...form.register("lastName")} />
            </Field>
          </div>
          <Field label={t("business.email")} error={message(errors.email?.message)}>
            <Input id="business-email" type="email" autoComplete="email" {...form.register("email")} />
          </Field>
          <Field label={t("business.phone")} optional error={message(errors.phone?.message)}>
            <Input id="business-phone" type="tel" autoComplete="tel" {...form.register("phone")} />
          </Field>
          <Checkbox label={t("business.logoConsent")} checked={form.watch("logoConsent")} onCheckedChange={(checked) => form.setValue("logoConsent", checked === true)} />
        </form>
      </HubStep>
    );
  }

  // Tiers.
  return (
    <HubStep
      label={t("types.business.label")}
      steps={labels}
      current={1}
      parent={{ action: "give", type: "business" }}
      actions={
        <Button
          type="button"
          onClick={() => {
            if (!tier) return setTierError(true);
            hub.push({ ...state, step: "details" });
          }}
        >
          {t("continue")}
        </Button>
      }
    >
      <HubTitle intro={t("business.tiersIntro")}>{t("business.tiersTitle")}</HubTitle>
      <RadioCards
        label={t("business.tierLabel")}
        options={tiers.map((x) => {
          const meals = mealsFor(x.monthlyAmount * 12, data.mealsPerDollar);
          return {
            value: x.key,
            label: t("business.tierPrice", { name: x.name, amount: formatMoney(x.monthlyAmount, locale) }),
            description: [x.benefits.join(" · "), meals ? t("business.mealsYear", { count: meals }) : null].filter(Boolean).join(" · ") || undefined,
          };
        })}
        value={draft.tierKey || null}
        onValueChange={(tierKey) => {
          update({ tierKey });
          setTierError(false);
        }}
        error={tierError ? t("errors.tier") : undefined}
      />
      <div>
        <Button type="button" variant="tertiary" onClick={() => hub.push({ ...state, step: "inquiry" })}>
          {t("business.talkFirst")}
        </Button>
      </div>
    </HubStep>
  );
}
