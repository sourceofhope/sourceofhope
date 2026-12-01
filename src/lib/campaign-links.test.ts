import { describe, expect, it } from "vitest";
import { buildCampaignLink, campaignUtm, utmWord } from "./campaign-links";
import { parseHub } from "./hub-url";
import { readUtm } from "./attribution";

const origin = "https://thesourceofhope.org";

describe("campaignUtm", () => {
  it("follows the naming rules per placement", () => {
    const event = { campaign: { eventSlug: "serving-hope-2026-12" } };
    expect(campaignUtm({ placement: "eventbrite", ...event })).toEqual({ utm_source: "eventbrite", utm_medium: "event_page", utm_campaign: "serving_hope_2026_12" });
    expect(campaignUtm({ placement: "print", ...event })).toMatchObject({ utm_source: "print", utm_medium: "flyer_qr" });
    expect(campaignUtm({ placement: "social", network: "instagram", ...event })).toMatchObject({ utm_source: "instagram", utm_medium: "post" });
    expect(campaignUtm({ placement: "partner", partnerName: "North Texas Food Bank", ...event })).toMatchObject({ utm_source: "partner_north_texas_food_bank", utm_medium: "referral" });
    expect(campaignUtm({ placement: "email", ...event })).toMatchObject({ utm_source: "email", utm_medium: "newsletter" });
  });

  it("names a campaign with its year and month", () => {
    expect(campaignUtm({ placement: "email", campaign: { name: "Year-End Appeal", year: 2026, month: 12 } }).utm_campaign).toBe("year_end_appeal_2026_12");
    expect(campaignUtm({ placement: "email", campaign: { name: "Spring", year: 2027, month: 3 } }).utm_campaign).toBe("spring_2027_03");
  });

  it("adds content only when given", () => {
    expect(campaignUtm({ placement: "print", campaign: { eventSlug: "x" }, content: "Door Flyer B" }).utm_content).toBe("door_flyer_b");
  });
});

describe("buildCampaignLink", () => {
  it("opens the chosen Hub state and carries the UTMs the site reads", () => {
    const { url } = buildCampaignLink({ origin, path: "/events", state: { action: "volunteer", event: "park-cleanup", step: "shift" }, placement: "print", campaign: { eventSlug: "park-cleanup" } });
    expect(url).toBe("https://thesourceofhope.org/events?action=volunteer&event=park-cleanup&step=shift&utm_source=print&utm_medium=flyer_qr&utm_campaign=park_cleanup");
    const search = new URL(url).search;
    expect(parseHub(search)).toEqual({ action: "volunteer", event: "park-cleanup", step: "shift" });
    expect(readUtm(search)).toEqual({ utm_source: "print", utm_medium: "flyer_qr", utm_campaign: "park_cleanup" });
  });

  it("links a Give door", () => {
    expect(buildCampaignLink({ origin, path: "/", state: { action: "give", type: "monthly" }, placement: "email", campaign: { name: "Giving Tuesday", year: 2026, month: 12 } }).url).toBe(
      "https://thesourceofhope.org/?action=give&type=monthly&utm_source=email&utm_medium=newsletter&utm_campaign=giving_tuesday_2026_12",
    );
  });
});

describe("utmWord", () => {
  it("lowercases and joins words with underscores", () => {
    expect(utmWord("  Café  Night! ")).toBe("cafe_night");
  });
});
