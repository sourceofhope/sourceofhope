"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { z } from "zod";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input, useZodForm } from "@/components/ui/field";
import { TextLink } from "@/components/ui/link";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { trackEvent } from "@/lib/analytics";
import { subscribeToNewsletter, type NewsletterResult } from "@/lib/newsletter/actions";

export type NewsletterFormProps = {
  /** Adds the address to the Constant Contact list (spec §9.9). Defaults to the server action; tests pass a stub. */
  subscribe?: (email: string, honeypot: string) => Promise<NewsletterResult>;
  /** Where the form sits, for analytics only. */
  placement?: "footer" | "media" | "hub";
};

/** NewsletterForm: one email field and Sign up (footer, News & Media, the Hub's empty states). */
export function NewsletterForm({ subscribe = subscribeToNewsletter, placement = "footer" }: NewsletterFormProps) {
  const t = useTranslations("Shell.footer");
  const schema = useMemo(() => z.object({ email: z.email(t("emailInvalid")), website: z.string() }), [t]);
  const form = useZodForm(schema, { defaultValues: { email: "", website: "" } });
  const [result, setResult] = useState<NewsletterResult | null>(null);
  const error = form.formState.errors.email?.message ?? (result === "invalid" ? t("emailInvalid") : undefined);

  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={form.handleSubmit(async ({ email, website }) => {
        setResult(null);
        let outcome: NewsletterResult;
        try {
          outcome = await subscribe(email, website);
        } catch {
          outcome = "failed";
        }
        setResult(outcome);
        if (outcome === "subscribed") {
          form.reset();
          trackEvent({ name: "newsletter_signup", props: { placement } });
        }
      })}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <div className="flex-1">
          <Field label={t("email")} error={error}>
            <Input type="email" autoComplete="email" {...form.register("email")} />
          </Field>
        </div>
        <div className="sm:pt-8">
          <Button type="submit" loading={form.formState.isSubmitting}>
            {t("signUp")}
          </Button>
        </div>
      </div>
      <VisuallyHidden>
        <label>
          {t("website")}
          <input type="text" tabIndex={-1} autoComplete="off" {...form.register("website")} />
        </label>
      </VisuallyHidden>
      <p className="text-sm text-muted">{t.rich("newsletterPrivacy", { link: (chunks) => <TextLink href="/privacy">{chunks}</TextLink> })}</p>
      {result === "subscribed" ? <Alert tone="success">{t("newsletterDone")}</Alert> : null}
      {result === "unavailable" ? <Alert tone="info">{t("newsletterPending")}</Alert> : null}
      {result === "too_many" ? <Alert tone="danger">{t("newsletterTooMany")}</Alert> : null}
      {result === "failed" ? <Alert tone="danger">{t("newsletterFailed")}</Alert> : null}
    </form>
  );
}
