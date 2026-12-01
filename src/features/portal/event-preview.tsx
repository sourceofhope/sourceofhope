"use client";

import { useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Heading } from "@/components/ui/heading";
import { Image } from "@/components/ui/image";
import { Tab, Tabs, TabsList, TabsPanel } from "@/components/ui/tabs";
import { formatEventDate, formatTimeRange } from "@/i18n/format";
import { sanityAssetUrl } from "@/lib/content/image";
import { platformProblems, type EventForm, type Platform } from "@/lib/events/editor-schema";
import { zonedToUtc } from "@/lib/events/time";
import { hubSearch } from "@/lib/hub-url";

const noSubscribe = () => () => {};

/** The site's origin for links in the packet; the canonical domain until the page is in the browser. */
function useOrigin() {
  return useSyncExternalStore(
    noSubscribe,
    () => window.location.origin,
    () => "https://thesourceofhope.org",
  );
}

function Problems({ platform, problems }: { platform: Platform; problems: string[] }) {
  const t = useTranslations("Staff.editor.preview");
  if (!problems.length)
    return (
      <Alert tone="success">
        <p className="m-0">{t("ready", { platform: t(`platforms.${platform}`) })}</p>
      </Alert>
    );
  return (
    <Alert tone="warning" title={t("missingTitle", { platform: t(`platforms.${platform}`) })}>
      <ul className="m-0 pl-5">
        {problems.map((p) => (
          <li key={p}>{t(`missing.${p}` as "missing.title")}</li>
        ))}
      </ul>
    </Alert>
  );
}

/**
 * The editor's preview pane (spec §15): the same record as it will appear on
 * the website, in Eventbrite and in the Facebook packet, with what each one
 * still needs.
 */
export function EventPreview({ event, imageBase }: { event: EventForm; programs: { key: string; name: string }[]; imageBase: { projectId: string; dataset: string } | null }) {
  const t = useTranslations("Staff.editor.preview");
  const e = useTranslations("Events");
  const origin = useOrigin();
  const [copied, setCopied] = useState(false);
  const problems = platformProblems(event);
  const starts = event.date ? new Date(zonedToUtc(event.date, event.startTime)) : null;
  const ends = event.date ? new Date(zonedToUtc(event.date, event.endTime)) : null;
  const when = starts && ends ? e("at", { date: formatEventDate(starts, "en-US"), time: formatTimeRange(starts, ends, "en-US") }) : t("noDate");
  const where = [event.venueName, event.address].filter(Boolean).join(", ");
  const image = imageBase && event.imageAsset && event.imageConsent ? sanityAssetUrl(event.imageAsset, imageBase.projectId, imageBase.dataset) : null;
  const slug = event.slug || "event";
  const detailsUrl = `${origin}/events${hubSearch({ action: "event", event: slug })}`;
  const signUpUrl = `${origin}/events${hubSearch({ action: "volunteer", event: slug, step: "shift" })}`;
  const link = event.shifts.length ? signUpUrl : detailsUrl;
  const packet = [event.title, [when, where].filter(Boolean).join(" · "), "", event.summary, "", event.shifts.length ? t("packetSignUp", { url: signUpUrl }) : t("packetDetails", { url: detailsUrl })]
    .filter((line, i, all) => !(line === "" && all[i - 1] === ""))
    .join("\n");

  return (
    <div className="flex flex-col gap-3">
      <Heading level={2} size="xl">
        {t("title")}
      </Heading>
      <Tabs defaultValue="website">
        <TabsList aria-label={t("tabs")}>
          <Tab value="website">{t("platforms.website")}</Tab>
          <Tab value="eventbrite">{t("platforms.eventbrite")}</Tab>
          <Tab value="facebook_packet">{t("platforms.facebook_packet")}</Tab>
        </TabsList>
        <div className="pt-4">
          <TabsPanel value="website">
            <div className="flex flex-col gap-4">
              <Problems platform="website" problems={problems.website} />
              <div className="overflow-hidden rounded-md border border-line">
                {image ? <Image src={image.src} alt={event.imageAlt} width={image.width} height={image.height} sizes="400px" className="aspect-video w-full object-cover" /> : <div className="grid aspect-video place-items-center bg-surface-muted text-sm text-muted">{t("noImage")}</div>}
                <div className="flex flex-col gap-2 p-4">
                  <div className="flex flex-wrap gap-1.5">
                    {event.ownership === "partner" ? <Badge tone="neutral">{e("badges.partner")}</Badge> : null}
                    {event.openToPublic || event.needCategories.length ? <Badge tone="public">{e("badges.public")}</Badge> : null}
                    {event.shifts.length ? <Badge tone="volunteer">{e("badges.volunteer")}</Badge> : null}
                  </div>
                  <p className="m-0 font-heading text-xl font-bold text-ink">{event.title || t("untitled")}</p>
                  <p className="m-0 text-sm text-muted">{when}</p>
                  {where ? <p className="m-0 text-sm text-muted">{where}</p> : null}
                  {event.summary ? <p className="m-0 text-ink-soft">{event.summary}</p> : null}
                </div>
              </div>
            </div>
          </TabsPanel>
          <TabsPanel value="eventbrite">
            <div className="flex flex-col gap-4">
              <Problems platform="eventbrite" problems={problems.eventbrite} />
              <dl className="m-0 flex flex-col gap-3 rounded-md border border-line p-4 text-sm">
                {(
                  [
                    [t("fields.name"), event.title],
                    [t("fields.when"), when],
                    [t("fields.location"), where],
                    [t("fields.summary"), event.summary],
                    [t("fields.description"), event.description],
                    [t("fields.ticket"), event.shifts.length ? t("rsvp", { url: signUpUrl }) : t("rsvpGuests")],
                  ] as [string, string][]
                ).map(([label, value]) => (
                  <div key={label}>
                    <dt className="font-semibold text-ink">{label}</dt>
                    <dd className="m-0 whitespace-pre-line text-ink-soft">{value || t("empty")}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </TabsPanel>
          <TabsPanel value="facebook_packet">
            <div className="flex flex-col gap-4">
              <Problems platform="facebook_packet" problems={problems.facebook_packet} />
              {image ? <Image src={image.src} alt={event.imageAlt} width={image.width} height={image.height} sizes="400px" className="aspect-video w-full rounded-md object-cover" /> : null}
              <pre className="m-0 rounded-md border border-line bg-surface-muted p-4 font-sans text-sm whitespace-pre-wrap text-ink">{packet}</pre>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(packet);
                      setCopied(true);
                    } catch {
                      setCopied(false);
                    }
                  }}
                >
                  {t("copyText")}
                </Button>
                <span role="status" className="text-sm text-muted">
                  {copied ? t("copied") : null}
                </span>
              </div>
              <p className="m-0 text-sm text-muted">{t("packetLink", { url: link })}</p>
            </div>
          </TabsPanel>
        </div>
      </Tabs>
    </div>
  );
}
