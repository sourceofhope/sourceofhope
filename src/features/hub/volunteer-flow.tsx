"use client";

import { useTranslations } from "next-intl";
import type { VolunteerStep } from "@/lib/hub-url";
import { useHubEvent } from "./event-details";
import { HubLoading, HubStep, HubTitle } from "./hub-frame";
import { HubError } from "./hub-states";
import { LinkSteps } from "./volunteer/link-steps";
import { SignupFlow } from "./volunteer/signup-flow";
import { VolunteerLanding } from "./volunteer-door";

const LINK_STEPS: readonly VolunteerStep[] = ["sign", "complete", "guardian", "manage", "finish"];

/** Loads the chosen event, then runs the sign-up steps (spec §9.6). */
function EventSignup({ slug, step }: { slug: string; step: VolunteerStep }) {
  const t = useTranslations("Hub.volunteer");
  const data = useHubEvent(slug);
  if (data.status === "ready") return <SignupFlow event={data.data.event} step={step} />;
  return (
    <HubStep label={t("door")} parent={{ action: "volunteer" }}>
      {data.status === "loading" ? <HubLoading /> : null}
      {data.status === "error" ? <HubError onRetry={data.retry} /> : null}
      {data.status === "not-found" ? <HubTitle>{t("notFound")}</HubTitle> : null}
    </HubStep>
  );
}

/** Routes Volunteer's URL state to its step. Emailed-link steps work from a link session, not the URL. */
export function VolunteerFlow({ event, step }: { event?: string; step?: VolunteerStep }) {
  if (step && LINK_STEPS.includes(step)) return <LinkSteps step={step} />;
  if (event) return <EventSignup slug={event} step={step ?? "shift"} />;
  return <VolunteerLanding />;
}
