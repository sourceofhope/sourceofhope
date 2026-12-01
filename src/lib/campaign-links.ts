import { hubSearch, type HubState } from "./hub-url";

/*
 * Campaign links and QR codes (slice 5.5, 02 §3 and §6.2). Staff choose
 * where a link goes and where it will be placed; the UTMs follow the naming
 * rules, so nobody types a query string. All values lowercase, words joined
 * by underscores.
 */

export const PLACEMENTS = ["eventbrite", "website", "email", "social", "partner", "print"] as const;
export type Placement = (typeof PLACEMENTS)[number];
export const SOCIAL_NETWORKS = ["facebook", "instagram", "linkedin", "x"] as const;
export type SocialNetwork = (typeof SOCIAL_NETWORKS)[number];

export type CampaignInput = {
  origin: string;
  /** The page the Hub opens on; "/" unless an event link goes to /events. */
  path: string;
  state: HubState;
  placement: Placement;
  network?: SocialNetwork;
  partnerName?: string;
  /** An event's slug, or a campaign name with its month (`year_end`, 2026, 12). */
  campaign: { eventSlug: string } | { name: string; year: number; month: number };
  content?: string;
};

export type Utm = { utm_source: string; utm_medium: string; utm_campaign: string; utm_content?: string };

/** Lowercase words joined by underscores: "Year-End Appeal!" → "year_end_appeal". */
export function utmWord(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
}

const MEDIUM: Record<Placement, string> = {
  eventbrite: "event_page",
  website: "referral",
  email: "newsletter",
  social: "post",
  partner: "referral",
  print: "flyer_qr",
};

export function campaignUtm(input: Omit<CampaignInput, "origin" | "path" | "state">): Utm {
  const source =
    input.placement === "social" ? (input.network ?? "facebook") : input.placement === "partner" ? `partner_${utmWord(input.partnerName ?? "") || "unnamed"}` : input.placement;
  const campaign =
    "eventSlug" in input.campaign ? utmWord(input.campaign.eventSlug) : `${utmWord(input.campaign.name)}_${input.campaign.year}_${String(input.campaign.month).padStart(2, "0")}`;
  const content = input.content ? utmWord(input.content) : "";
  return { utm_source: source, utm_medium: MEDIUM[input.placement], utm_campaign: campaign, ...(content ? { utm_content: content } : {}) };
}

/** The full link: the Hub state on the page, then the UTMs. */
export function buildCampaignLink(input: CampaignInput): { url: string; utm: Utm } {
  const utm = campaignUtm(input);
  const search = hubSearch(input.state, new URLSearchParams(utm as Record<string, string>));
  return { url: `${input.origin.replace(/\/$/, "")}${input.path}${search}`, utm };
}
