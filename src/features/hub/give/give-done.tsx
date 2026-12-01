"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { LinkIcon } from "@heroicons/react/24/outline";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ORGANIZATION } from "@/content/organization";
import { formatMoney } from "@/i18n/format";
import type { AppLocale } from "@/i18n/locales";
import type { GiveType, HubState } from "@/lib/hub-url";
import { clearDraft } from "../draft";
import { useHub } from "../hub-context";
import { HubActions, HubLoading, HubSheet, HubTitle } from "../hub-frame";
import { HubError } from "../hub-states";
import { useHubData } from "../use-hub-data";

type GiveState = Extract<HubState, { action: "give" }>;
type Status = { amountCents: number; kind: "once" | "monthly" | "business"; status: "succeeded" | "processing" | "failed" | "pending" | "refunded"; email: string | null };

const POLL_MS = 2000;
const POLL_TRIES = 8;

function ShareGiving() {
  const t = useTranslations("Hub.give.done");
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 text-ink-soft">{t("share")}</p>
      <div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(`${window.location.origin}/?action=give`);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          <LinkIcon aria-hidden="true" />
          {t("copy")}
        </Button>
      </div>
      <p role="status" className="m-0 min-h-6 text-sm text-muted">
        {copied ? t("copied") : null}
      </p>
    </div>
  );
}

/**
 * Give's last step (spec §9.7): thank-you, receipt note and, for monthly
 * gifts, the one cancellation message on the site. It replaced the flow's
 * history, so Back closes the Hub. Status comes from `ref`; the webhook
 * is the source of truth, so a just-finished payment may read "pending"
 * for a moment and is checked again.
 */
export function GiveDone({ state }: { state: GiveState & { type: GiveType; ref: string } }) {
  const t = useTranslations("Hub.give.done");
  const hub = useHub();
  const locale = useLocale() as AppLocale;
  const data = useHubData<Status>(`/api/give/status?ref=${state.ref}`);
  const [tries, setTries] = useState(0);
  const status = data.status === "ready" ? data.data.status : null;
  const { retry } = data;

  useEffect(() => {
    if (status !== "pending" || tries >= POLL_TRIES) return;
    const timer = window.setTimeout(() => {
      setTries((n) => n + 1);
      retry();
    }, POLL_MS);
    return () => window.clearTimeout(timer);
  }, [status, tries, retry]);

  useEffect(() => {
    if (status === "succeeded" || status === "processing") {
      if (state.type === "once" || state.type === "monthly") clearDraft(`give:${state.type}`);
      if (state.type === "business") clearDraft("give:business");
    }
  }, [status, state.type]);

  const close = (
    <HubActions>
      <Button type="button" onClick={hub.close}>
        {t("close")}
      </Button>
    </HubActions>
  );

  if (data.status === "loading" || (status === "pending" && tries < POLL_TRIES)) {
    return (
      <HubSheet>
        <HubTitle>{t("confirming")}</HubTitle>
        <HubLoading />
      </HubSheet>
    );
  }
  if (data.status === "error") {
    return (
      <HubSheet>
        <HubTitle>{t("confirming")}</HubTitle>
        <HubError onRetry={data.retry} />
      </HubSheet>
    );
  }
  if (data.status === "not-found") {
    return (
      <>
        <HubSheet>
          <HubTitle>{t("notFoundTitle")}</HubTitle>
          <p className="m-0 text-ink-soft">{t("notFound", { phone: ORGANIZATION.phone.display })}</p>
        </HubSheet>
        {close}
      </>
    );
  }

  const gift = data.data!;
  const amount = formatMoney(gift.amountCents / 100, locale, { cents: gift.amountCents % 100 !== 0 });
  if (gift.status === "failed") {
    return (
      <>
        <HubSheet>
          <HubTitle>{t("failedTitle")}</HubTitle>
          <Alert tone="danger">{t("failed")}</Alert>
        </HubSheet>
        <HubActions>
          <Button type="button" onClick={() => hub.replace({ action: "give", type: state.type, designation: state.designation, step: "payment" })}>
            {t("tryAgain")}
          </Button>
        </HubActions>
      </>
    );
  }

  return (
    <>
      <HubSheet>
        <HubTitle intro={t(`thanks.${gift.kind}`, { amount })}>{t("title")}</HubTitle>
        {gift.status === "processing" || gift.status === "pending" ? <Alert tone="info">{t("processing")}</Alert> : null}
        {gift.email ? <p className="m-0 text-ink">{t("receipt", { email: gift.email })}</p> : null}
        {gift.kind !== "once" ? <p className="m-0 text-ink">{t("manage")}</p> : null}
        <ShareGiving />
      </HubSheet>
      {close}
    </>
  );
}
