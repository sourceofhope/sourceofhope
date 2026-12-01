import { ORGANIZATION } from "./organization";

/**
 * Built-in Give content (spec §9.7) until the v2 Sanity `plannedGiving`,
 * `sponsorTiers` and `siteSettings` documents are filled in. Content tasks:
 * the meals-per-dollar ratio, the planned-giving reply time and the sponsor
 * tiers. Until they're set, the impact line is hidden, the reply time isn't
 * promised, and businesses go straight to "Talk to us".
 */

export type PlannedGivingContent = {
  intro: string;
  ways: { title: string; body: string }[];
  legalName: string;
  next: string;
  /** "We'll contact you within {n} business days"; null until TSOH sets n. */
  replyDays: number | null;
};

export type SponsorTier = { key: string; name: string; monthlyAmount: number; benefits: string[] };

export const FALLBACK_PLANNED_GIVING: PlannedGivingContent = {
  intro: "A planned gift lets you support families in Dallas–Fort Worth for years to come. Many planned gifts cost you nothing today.",
  ways: [
    {
      title: "A gift in your will or trust",
      body: "Name The Source of Hope in your will or living trust for a set amount, a percentage, or what remains after your other gifts.",
    },
    {
      title: "Beneficiary designations",
      body: "Name us as a beneficiary of a retirement account, life insurance policy or bank account. You do this with the account's own form, without changing your will.",
    },
    {
      title: "Something else",
      body: "If you have another kind of gift in mind, we're glad to talk it through with you.",
    },
  ],
  legalName: `${ORGANIZATION.name} (EIN ${ORGANIZATION.ein}), ${ORGANIZATION.address.street}, ${ORGANIZATION.address.city}`,
  next: "Send us a note and we'll contact you to talk about your plans. This form asks for a conversation; it isn't a legal document. Please talk with your attorney or financial advisor before changing your will or accounts.",
  replyDays: null,
};

export const FALLBACK_SPONSOR_TIERS: readonly SponsorTier[] = [];

/** Meals per dollar for the impact line; null hides it (content task). */
export const FALLBACK_MEALS_PER_DOLLAR: number | null = null;
