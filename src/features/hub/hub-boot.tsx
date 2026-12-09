import { Skeleton } from "@/components/ui/skeleton";

/*
 * The Hub's frame before any script has run (design review 2026-12-09).
 * When the URL opens the Hub (a deep link, or Get Help's fresh page load,
 * hub-history.ts), the first paint already shows the overlay, so the page
 * doesn't flash without it while the Hub's code loads. The browser holds
 * the old page on screen until that first paint, so a door switch that
 * reloads reads as one continuous overlay. ActionHub clears the flag once
 * the real dialog is up; the dialog skips its entrance animation meanwhile.
 * Without JavaScript the flag is never set and nothing shows.
 */

export const HUB_BOOT_ATTRIBUTE = "data-hub-boot";

// Tiny and synchronous on purpose: it must run before the first paint.
// The timeout is a safety net if the Hub's code never loads.
const BOOT_SCRIPT = `(function(){try{var p=new URLSearchParams(location.search);if(p.get("action")||p.get("event")){var r=document.documentElement;r.setAttribute("${HUB_BOOT_ATTRIBUTE}","");setTimeout(function(){r.removeAttribute("${HUB_BOOT_ATTRIBUTE}")},10000)}}catch(e){}})()`;

export function HubBoot() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
      <div aria-hidden="true" className="fixed inset-0 z-50 hidden bg-scrim hub-boot:block">
        <div className="fixed inset-0 flex h-dvh w-full flex-col overflow-hidden bg-surface shadow-overlay md:inset-4 md:m-auto md:h-120 md:max-w-dialog md:rounded-lg">
          <div className="h-14 shrink-0 bg-surface-muted" />
          <div className="flex flex-col gap-4 px-4 py-6 md:px-6">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
          </div>
        </div>
      </div>
    </>
  );
}
