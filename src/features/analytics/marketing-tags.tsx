"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { GoogleTagManager } from "@next/third-parties/google";
import { GTM_ID, markGoogleTagsLoaded } from "@/lib/google-tags";
import { parseHub } from "@/lib/hub-url";

/*
 * Google Tag Manager (spec §16: "the existing GTM container stays"). It
 * loads only once the visitor is on a page outside the Hub; Get Help always
 * runs in a document without it (src/lib/google-tags.ts). The site carries
 * no ad pixels, so it needs no cookie banner (spec §16); the Google Ads tag
 * the old layout loaded directly was removed for that reason.
 */

export { GTM_ID };

function Tags() {
  const searchParams = useSearchParams();
  const inHub = parseHub(searchParams) !== null;
  // Load once the visitor has been on a page outside the Hub; never unload.
  const [allowed, setAllowed] = useState(!inHub);
  if (!inHub && !allowed) setAllowed(true);

  if (!allowed) return null;
  markGoogleTagsLoaded();
  return <GoogleTagManager gtmId={GTM_ID} />;
}

export function MarketingTags() {
  return (
    <Suspense fallback={null}>
      <Tags />
    </Suspense>
  );
}
