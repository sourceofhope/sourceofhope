"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Heading } from "@/components/ui/heading";
import { ExternalLink } from "@/components/ui/link";
import { Table, TableHead, Td, Th } from "@/components/ui/table";
import type { PlatformState } from "@/lib/events/publishing";
import { setPublished, type PublishResult } from "./publish-actions";

function publishVerb(row: PlatformState): "retry" | "update" | "markPosted" | "publish" {
  if (row.status === "failed") return "retry";
  if (row.status === "needs_update") return "update";
  return row.platform === "facebook_packet" ? "markPosted" : "publish";
}

const TONE = { published: "success", failed: "danger", needs_update: "warning", manual_needed: "warning", publishing: "info", not_published: "neutral" } as const;

/** Where the event is live, one row per platform, with its status chip and the next action (spec §15). */
export function PublishPanel({ eventId, state }: { eventId: string; state: PlatformState[] }) {
  const t = useTranslations("Staff.publish");
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<PublishResult | null>(null);

  const act = (platform: PlatformState["platform"], publish: boolean) =>
    start(async () => {
      setBusy(`${platform}:${publish}`);
      setResult(await setPublished(eventId, platform, publish));
      setBusy(null);
    });

  return (
    <section aria-labelledby="publishing" className="flex flex-col gap-4 rounded-md border border-line p-5">
      <Heading level={2} size="xl" id="publishing">
        {t("title")}
      </Heading>
      <Table caption={t("caption")} hideCaption>
        <TableHead>
          <tr>
            <Th>{t("platform")}</Th>
            <Th>{t("status")}</Th>
            <Th>{t("action")}</Th>
          </tr>
        </TableHead>
        <tbody>
          {state.map((row) => {
            const live = row.status === "published" || row.status === "needs_update";
            const label = t(`platforms.${row.platform}`);
            return (
              <tr key={row.platform}>
                <Td>
                  <span className="font-semibold text-ink">{label}</span>
                  {row.externalUrl ? (
                    <span className="block">
                      <ExternalLink href={row.externalUrl as `https://${string}`} newTab>
                        {t("view")}
                      </ExternalLink>
                    </span>
                  ) : null}
                </Td>
                <Td>
                  {!row.connected ? <Badge tone="neutral">{t("notConnected")}</Badge> : <Badge tone={TONE[row.status]}>{t(`statuses.${row.status}`)}</Badge>}
                  {row.lastError ? <span className="mt-1 block text-xs text-danger">{row.lastError}</span> : null}
                  {row.problems.length && !live ? <span className="mt-1 block text-xs text-muted">{t("problems", { count: row.problems.length })}</span> : null}
                </Td>
                <Td>
                  {!row.connected ? (
                    <span className="text-sm text-muted">{t("connectFirst")}</span>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {(!live || row.status === "needs_update" || row.status === "failed") && (row.platform !== "website" || !live) ? (
                        <Button
                          type="button"
                          size="sm"
                          aria-label={t("actionFor", { action: t(publishVerb(row)), platform: label })}
                          loading={busy === `${row.platform}:true`}
                          disabled={pending || row.problems.length > 0}
                          onClick={() => act(row.platform, true)}
                        >
                          {t(publishVerb(row))}
                        </Button>
                      ) : null}
                      {live ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="tertiary"
                          aria-label={t("actionFor", { action: t(row.platform === "facebook_packet" ? "markNotPosted" : "unpublish"), platform: label })}
                          loading={busy === `${row.platform}:false`}
                          disabled={pending}
                          onClick={() => act(row.platform, false)}
                        >
                          {row.platform === "facebook_packet" ? t("markNotPosted") : t("unpublish")}
                        </Button>
                      ) : null}
                    </div>
                  )}
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
      <div aria-live="polite">{result && !result.ok ? <Alert tone="danger">{t(`errors.${result.error}`)}</Alert> : null}</div>
    </section>
  );
}
