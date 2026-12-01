"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useHub } from "../hub-context";

/**
 * "Sign now" (spec §9.6): DocuSign's signing page, fetched fresh for this
 * session, then back to the Hub. "Email me the link instead" needs nothing:
 * the sign link is already in the confirmation email.
 */
export function SignNow({ names }: { names?: string }) {
  const t = useTranslations("Hub.volunteer.sign");
  const hub = useHub();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Alert tone="info" title={t("title")}>
      <p className="m-0">{names ? t("textFor", { names }) : t("text")}</p>
      <div className="flex flex-wrap items-center gap-3 pt-3">
        <Button
          type="button"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            hub.setBusy(true);
            const response = await fetch("/api/volunteer/sign", { method: "POST", credentials: "same-origin" }).catch(() => null);
            const result = (await response?.json().catch(() => null)) as { ok: boolean; url?: string; error?: string } | null;
            if (result?.ok && result.url) {
              window.location.assign(result.url);
              return;
            }
            hub.setBusy(false);
            setBusy(false);
            setError(result?.error ?? "failed");
          }}
        >
          {t("now")}
        </Button>
        <span className="text-sm text-muted">{t("orEmail")}</span>
      </div>
      {error ? <p className="m-0 pt-2 font-semibold text-danger">{t(`errors.${error as "failed"}`)}</p> : null}
    </Alert>
  );
}
