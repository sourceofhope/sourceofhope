/**
 * Community partners on the Store page (design review 2026-12-05, from the
 * original store's "Shop Beyond Our Store"). Shopping with them using the
 * code gives a discount and sends a donation to TSOH. Add `href` when a
 * partner gives us a link to their booking page.
 */
export type CommunityPartner = { name: string; code?: string; mentionUs?: true; href?: `https://${string}` };

export const COMMUNITY_PARTNERS: readonly CommunityPartner[] = [
  { name: "12 Cuts Brazilian Steakhouse", code: "SOURCEOFHOPE" },
  { name: "Local Spa & Beauty Services", code: "HOPEGLOW" },
  { name: "Stone Global Realty", mentionUs: true },
  { name: "Stone Construction", mentionUs: true },
  { name: "Stone International Wellness Center", code: "HOPEWELLNESS10" },
];
