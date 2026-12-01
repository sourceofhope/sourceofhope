/*
 * Google Tag Manager's presence on the page (spec §16). Get Help makes no
 * third-party requests (spec §9.5), and once Tag Manager has loaded nothing
 * can reliably stop it, so Get Help never runs in a document that loaded it:
 * the tags load only outside the Hub, and opening Get Help from a page that
 * has them is a full page load into the Hub (hub-history.ts).
 */

export const GTM_ID = "GTM-P9G4WGS3";

let loaded = false;

/** Called when the page starts loading Tag Manager. */
export function markGoogleTagsLoaded() {
  loaded = true;
}

export function googleTagsLoaded(): boolean {
  return loaded;
}
