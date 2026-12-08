"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { keepIntakeSeparate, markCancelledOrderHandled, mergeIntakePerson, type VolunteerResult } from "./volunteer-actions";

function useAction() {
  const [result, setResult] = useState<VolunteerResult | null>(null);
  const [pending, start] = useTransition();
  // Success is a toast: the item leaves the list as soon as the page refreshes.
  const act = (fn: () => Promise<VolunteerResult>, message: string) =>
    start(async () => {
      const next = await fn();
      setResult(next);
      if (next.ok) toast.success(message);
    });
  return { result, pending, act };
}

function Outcome({ result }: { result: VolunteerResult | null }) {
  const t = useTranslations("Staff.volunteers.errors");
  return <div aria-live="polite">{result && !result.ok ? <Alert tone="danger">{t(result.error)}</Alert> : null}</div>;
}

/** One possible match: merge into a candidate, or keep both. */
export function IntakeReviewActions({ reviewId, candidates }: { reviewId: string; candidates: { id: string; name: string }[] }) {
  const t = useTranslations("Staff.volunteers.intake");
  const { result, pending, act } = useAction();
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {candidates.map((c) => (
          <Button key={c.id} type="button" size="sm" disabled={pending} onClick={() => act(() => mergeIntakePerson(reviewId, c.id), t("merged"))}>
            {t("merge", { name: c.name })}
          </Button>
        ))}
        <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => act(() => keepIntakeSeparate(reviewId), t("keptSeparate"))}>
          {t("separate")}
        </Button>
      </div>
      <Outcome result={result} />
    </div>
  );
}

export function HandledButton({ orderId }: { orderId: string }) {
  const t = useTranslations("Staff.volunteers.intake");
  const { result, pending, act } = useAction();
  return (
    <div className="flex flex-col gap-2">
      <Button type="button" size="sm" variant="secondary" loading={pending} onClick={() => act(() => markCancelledOrderHandled(orderId), t("handledDone"))}>
        {t("handled")}
      </Button>
      <Outcome result={result} />
    </div>
  );
}
