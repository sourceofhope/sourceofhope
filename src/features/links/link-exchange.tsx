"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import { Spinner } from "@/components/ui/spinner";
import { TextLink } from "@/components/ui/link";
import { ORGANIZATION } from "@/content/organization";

type Outcome = "working" | "expired" | "failed";

/** Exchange the fragment's token, then leave: the token never reaches a server-seen URL. */
export function LinkExchange() {
  const t = useTranslations("Link");
  const [outcome, setOutcome] = useState<Outcome>("working");

  useEffect(() => {
    // A missing token is answered like an expired one by the server.
    const token = new URLSearchParams(window.location.hash.slice(1)).get("t") ?? "";
    // Drop the token from the address bar and history right away.
    window.history.replaceState(window.history.state, "", window.location.pathname);
    fetch("/api/link/exchange", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }), credentials: "same-origin" })
      .then(async (response) => {
        if (response.status === 404 || response.status === 410) return setOutcome("expired");
        if (!response.ok) return setOutcome("failed");
        const { redirect } = (await response.json()) as { redirect?: string };
        if (!redirect) return setOutcome("failed");
        window.location.replace(redirect);
      })
      .catch(() => setOutcome("failed"));
  }, []);

  if (outcome === "working") {
    return (
      <p role="status" className="flex items-center gap-2 text-ink-soft">
        <Spinner />
        {t("working")}
      </p>
    );
  }
  return (
    <Alert tone={outcome === "expired" ? "warning" : "danger"} title={t(outcome === "expired" ? "expiredTitle" : "failedTitle")}>
      <p className="m-0">{t(outcome === "expired" ? "expired" : "failed", { phone: ORGANIZATION.phone.display })}</p>
      <p className="m-0 pt-2">
        <TextLink href="/contact">{t("contact")}</TextLink>
      </p>
    </Alert>
  );
}
