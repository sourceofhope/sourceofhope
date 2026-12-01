"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import QRCode from "qrcode";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Heading } from "@/components/ui/heading";
import { RadioCards } from "@/components/ui/radio-cards";
import { Select } from "@/components/ui/select";
import { buildCampaignLink, PLACEMENTS, SOCIAL_NETWORKS, type Placement, type SocialNetwork } from "@/lib/campaign-links";
import { GIVE_TYPES, HELP_NEEDS, type GiveType, type HelpNeed, type HubState } from "@/lib/hub-url";
import { saveCampaignLink } from "./link-actions";

export type LinkEvent = { id: string; slug: string; title: string; hasShifts: boolean };

type Destination = "eventDetails" | "eventSignUp" | "give" | "volunteer" | "help";

const noSubscribe = () => () => {};

function download(name: string, href: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  a.click();
}

/** The campaign link and QR builder (slice 5.5): choose where it goes and where it's placed; the UTMs follow the rules. */
export function LinkBuilder({ events, siteUrl }: { events: LinkEvent[]; siteUrl: string }) {
  const t = useTranslations("Staff.links");
  const thisMonth = useSyncExternalStore(
    noSubscribe,
    () => new Date().toISOString().slice(0, 7),
    () => "2026-12",
  );
  const [destination, setDestination] = useState<Destination>(events.length ? "eventSignUp" : "give");
  const [eventId, setEventId] = useState(events[0]?.id ?? "");
  const [giveType, setGiveType] = useState<GiveType>("once");
  const [need, setNeed] = useState<HelpNeed | "">("");
  const [placement, setPlacement] = useState<Placement>("print");
  const [network, setNetwork] = useState<SocialNetwork>("facebook");
  const [partnerName, setPartnerName] = useState("");
  const [campaignName, setCampaignName] = useState("");
  const [month, setMonth] = useState("");
  const [content, setContent] = useState("");
  const [svg, setSvg] = useState("");
  const [status, setStatus] = useState<"copied" | "saved" | "saveFailed" | null>(null);

  const event = events.find((e) => e.id === eventId) ?? null;
  const forEvent = destination === "eventDetails" || destination === "eventSignUp";
  const [year, mon] = (month || thisMonth).split("-").map(Number);

  const link = useMemo(() => {
    if (forEvent && !event) return null;
    if (!forEvent && !campaignName.trim()) return null;
    let state: HubState;
    if (destination === "eventDetails") state = { action: "event", event: event!.slug };
    else if (destination === "eventSignUp") state = event!.hasShifts ? { action: "volunteer", event: event!.slug, step: "shift" } : { action: "event", event: event!.slug };
    else if (destination === "give") state = { action: "give", type: giveType };
    else if (destination === "volunteer") state = { action: "volunteer" };
    else state = need ? { action: "help", need } : { action: "help" };
    return buildCampaignLink({
      origin: siteUrl,
      path: forEvent ? "/events" : "/",
      state,
      placement,
      network,
      partnerName,
      campaign: forEvent ? { eventSlug: event!.slug } : { name: campaignName, year, month: mon },
      content,
    });
  }, [forEvent, event, campaignName, destination, giveType, need, siteUrl, placement, network, partnerName, year, mon, content]);

  useEffect(() => {
    let active = true;
    if (!link) return;
    QRCode.toString(link.url, { type: "svg", margin: 2, errorCorrectionLevel: "M", width: 240 }).then((value) => {
      if (active) setSvg(value);
    });
    return () => {
      active = false;
    };
  }, [link]);

  const fileBase = link ? `tsoh-${link.utm.utm_campaign}-${link.utm.utm_source}` : "tsoh-link";

  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <div className="flex flex-col gap-5">
        <RadioCards
          label={t("destination")}
          options={[
            ...(events.length
              ? [
                  { value: "eventSignUp" as const, label: t("destinations.eventSignUp"), description: t("destinationHints.eventSignUp") },
                  { value: "eventDetails" as const, label: t("destinations.eventDetails") },
                ]
              : []),
            { value: "give" as const, label: t("destinations.give") },
            { value: "volunteer" as const, label: t("destinations.volunteer") },
            { value: "help" as const, label: t("destinations.help") },
          ]}
          value={destination}
          onValueChange={setDestination}
        />
        {forEvent ? <Select label={t("event")} options={events.map((e) => ({ value: e.id, label: e.title }))} value={eventId} onValueChange={(v) => v && setEventId(v)} /> : null}
        {destination === "give" ? (
          <Select label={t("giveType")} options={GIVE_TYPES.map((v) => ({ value: v, label: t(`giveTypes.${v}`) }))} value={giveType} onValueChange={(v) => v && setGiveType(v)} />
        ) : null}
        {destination === "help" ? (
          <Select
            label={t("need")}
            optional
            options={[{ value: "", label: t("anyNeed") }, ...HELP_NEEDS.filter((n) => n !== "other").map((v) => ({ value: v, label: t(`needs.${v}`) }))]}
            value={need}
            onValueChange={(v) => setNeed((v ?? "") as HelpNeed | "")}
          />
        ) : null}
        <Select label={t("placement")} options={PLACEMENTS.map((v) => ({ value: v, label: t(`placements.${v}`) }))} value={placement} onValueChange={(v) => v && setPlacement(v)} />
        {placement === "social" ? (
          <Select label={t("network")} options={SOCIAL_NETWORKS.map((v) => ({ value: v, label: t(`networks.${v}`) }))} value={network} onValueChange={(v) => v && setNetwork(v)} />
        ) : null}
        {placement === "partner" ? (
          <Field label={t("partnerName")}>
            <Input value={partnerName} onChange={(e) => setPartnerName(e.currentTarget.value)} />
          </Field>
        ) : null}
        {!forEvent ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("campaignName")} description={t("campaignHint")}>
              <Input value={campaignName} onChange={(e) => setCampaignName(e.currentTarget.value)} />
            </Field>
            <Field label={t("month")}>
              <Input type="month" value={month || thisMonth} onChange={(e) => setMonth(e.currentTarget.value)} />
            </Field>
          </div>
        ) : null}
        <Field label={t("content")} optional description={t("contentHint")}>
          <Input value={content} onChange={(e) => setContent(e.currentTarget.value)} />
        </Field>
      </div>

      <section aria-labelledby="your-link" className="flex flex-col gap-4">
        <Heading level={2} size="xl" id="your-link">
          {t("yourLink")}
        </Heading>
        {!link ? (
          <Alert tone="info">{t("needCampaign")}</Alert>
        ) : (
          <>
            <Field label={t("url")}>
              <Input readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} />
            </Field>
            <dl className="m-0 grid grid-cols-2 gap-2 text-sm">
              {Object.entries(link.utm).map(([key, value]) => (
                <div key={key}>
                  <dt className="font-semibold text-ink">{key}</dt>
                  <dd className="m-0 text-ink-soft">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap gap-3">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={async () => {
                  await navigator.clipboard.writeText(link.url).catch(() => {});
                  setStatus("copied");
                }}
              >
                {t("copy")}
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={async () => {
                  const saved = await saveCampaignLink({ eventId: forEvent ? (event?.id ?? null) : null, placement, url: link.url, ...link.utm });
                  setStatus(saved.ok ? "saved" : "saveFailed");
                }}
              >
                {t("save")}
              </Button>
            </div>
            <p role="status" className="m-0 min-h-6 text-sm text-muted">
              {status ? t(`status.${status}`) : null}
            </p>
            {svg ? (
              <figure className="m-0 flex flex-col gap-3">
                {/* SVG markup the QR library generated from the link above; no user text is rendered as HTML. */}
                <div role="img" aria-label={t("qrAlt", { url: link.url })} className="w-60 rounded-md border border-line bg-surface p-2" dangerouslySetInnerHTML={{ __html: svg }} />
                <figcaption className="flex flex-wrap gap-3">
                  <Button type="button" variant="secondary" size="sm" onClick={() => download(`${fileBase}.svg`, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`)}>
                    {t("downloadSvg")}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={async () => download(`${fileBase}.png`, await QRCode.toDataURL(link.url, { margin: 2, errorCorrectionLevel: "M", width: 1024 }))}
                  >
                    {t("downloadPng")}
                  </Button>
                </figcaption>
              </figure>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}
