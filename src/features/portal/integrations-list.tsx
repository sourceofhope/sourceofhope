"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Heading } from "@/components/ui/heading";
import type { IntegrationKey, IntegrationStatus } from "@/lib/integrations";
import { runIntegrationCheck } from "./integration-actions";

/** One card per connection: set up or not, its mode, a live check, and the settings it needs by name (slice 5.6). */
export function IntegrationsList({ statuses }: { statuses: IntegrationStatus[] }) {
  const t = useTranslations("Staff.integrations");
  const [results, setResults] = useState<Partial<Record<IntegrationKey, { ok: boolean; detail: string }>>>({});
  const [checking, setChecking] = useState<IntegrationKey | null>(null);
  const [, start] = useTransition();

  return (
    <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-2">
      {statuses.map((item) => {
        const result = results[item.key];
        const name = t(`names.${item.key}`);
        return (
          <Card as="li" key={item.key}>
            <div className="flex flex-col gap-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Heading level={2} size="xl">
                  {name}
                </Heading>
                <div className="flex gap-1.5">
                  {item.mode ? <Badge tone={item.mode === "live" ? "success" : "warning"}>{t(`modes.${item.mode}`)}</Badge> : null}
                  <Badge tone={item.configured ? "success" : "neutral"}>{item.configured ? t("connected") : t("notConnected")}</Badge>
                </div>
              </div>
              <p className="m-0 text-sm text-ink-soft">{t(`uses.${item.key}`)}</p>
              <details className="text-sm">
                <summary className="cursor-pointer font-semibold text-ink">{t("settings")}</summary>
                <ul className="m-0 mt-2 pl-5 text-ink-soft">
                  {item.settings.map((setting) => (
                    <li key={setting}>
                      <code>{setting}</code>
                    </li>
                  ))}
                </ul>
                <p className="m-0 mt-2 text-muted">{t("reconnect")}</p>
              </details>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  aria-label={t("checkFor", { name })}
                  loading={checking === item.key}
                  onClick={() =>
                    start(async () => {
                      setChecking(item.key);
                      const next = await runIntegrationCheck(item.key);
                      setResults((current) => ({ ...current, [item.key]: next }));
                      setChecking(null);
                    })
                  }
                >
                  {t("check")}
                </Button>
                <span role="status" className={result ? (result.ok ? "text-sm font-semibold text-success" : "text-sm font-semibold text-danger") : "text-sm"}>
                  {result ? t(`results.${result.detail.startsWith("status") ? "status" : (result.detail as "answered")}`, { code: result.detail.replace("status", "") }) : null}
                </span>
              </div>
            </div>
          </Card>
        );
      })}
    </ul>
  );
}
