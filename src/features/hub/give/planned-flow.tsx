"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Heading } from "@/components/ui/heading";
import type { HubState } from "@/lib/hub-url";
import { useHubDraft } from "../draft";
import { useHub } from "../hub-context";
import { HubActions, HubSheet, HubStep, HubTitle } from "../hub-frame";
import type { GiveData } from "./give-data";
import { InquiryForm } from "./inquiry-form";

type GiveState = Extract<HubState, { action: "give" }>;

/** Give → Planned (spec §9.7): learn → inquiry → done. */
export function PlannedFlow({ state, data }: { state: GiveState; data: GiveData }) {
  const t = useTranslations("Hub.give");
  const hub = useHub();
  const { draft, update, clear } = useHubDraft<{ sent: boolean }>("give:planned", { sent: false });
  const labels = [t("steps.learn"), t("steps.contact")];
  // A thank-you without a sent inquiry (a pasted link) starts at the beginning.
  const step = state.step === "done" && !draft.sent ? "learn" : (state.step ?? "learn");

  useEffect(() => {
    if (step !== state.step) hub.replace({ ...state, step });
  }, [step, state, hub]);

  if (step === "done") {
    return (
      <>
        <HubSheet>
          <HubTitle>{t("done.inquiryTitle")}</HubTitle>
          <p className="m-0 text-ink">{data.planned.replyDays ? t("done.plannedDays", { days: data.planned.replyDays }) : t("done.planned")}</p>
        </HubSheet>
        <HubActions>
          <Button
            type="button"
            onClick={() => {
              clear();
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
        label={t("types.planned.label")}
        steps={labels}
        current={2}
        parent={{ ...state, step: "learn" }}
        actions={
          <Button type="submit" form="planned-inquiry">
            {t("inquiry.send")}
          </Button>
        }
      >
        <HubTitle intro={t("inquiry.plannedIntro")}>{t("inquiry.plannedTitle")}</HubTitle>
        <InquiryForm
          type="planned_giving"
          formId="planned-inquiry"
          onSent={() => {
            update({ sent: true });
            void hub.complete({ ...state, step: "done" });
          }}
        />
      </HubStep>
    );
  }

  return (
    <HubStep
      label={t("types.planned.label")}
      steps={labels}
      current={1}
      parent={{ action: "give", type: "planned" }}
      actions={
        <Button type="button" onClick={() => hub.push({ ...state, step: "inquiry" })}>
          {t("inquiry.talk")}
        </Button>
      }
    >
      <HubTitle intro={data.planned.intro}>{t("planned.title")}</HubTitle>
      <div className="flex flex-col gap-4">
        {data.planned.ways.map((way) => (
          <section key={way.title} className="flex flex-col gap-1">
            <Heading level={3} size="xl">
              {way.title}
            </Heading>
            <p className="m-0 text-ink-soft">{way.body}</p>
          </section>
        ))}
      </div>
      <div className="flex flex-col gap-1 rounded-md bg-surface-muted p-4">
        <p className="m-0 font-semibold text-ink">{t("planned.legalName")}</p>
        <p className="m-0 text-ink-soft">{data.planned.legalName}</p>
      </div>
      <section aria-labelledby="planned-next" className="flex flex-col gap-1">
        <Heading level={3} size="xl" id="planned-next">
          {t("planned.next")}
        </Heading>
        <p className="m-0 text-ink-soft">{data.planned.next}</p>
      </section>
    </HubStep>
  );
}
