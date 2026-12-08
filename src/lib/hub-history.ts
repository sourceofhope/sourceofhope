import { googleTagsLoaded } from "./google-tags";
import { hubSearch, parseHub, type HubState } from "./hub-url";

/*
 * Hub history rules (spec §9.3), on the browser's own history so Back and
 * Forward work as people expect:
 *  - opening from a page pushes an entry, so Back closes the Hub;
 *  - each step pushes an entry, so Back returns to the previous step;
 *  - completion replaces the flow's entries with one, so Back closes the Hub
 *    instead of returning into a finished form;
 *  - closing goes back past every Hub entry, or, when the Hub was opened by
 *    a URL (nothing to go back to), replaces the entry without Hub params.
 *
 * Each Hub entry records how many Hub entries sit at or below it
 * (`tsohHubDepth`). Next.js keeps custom history state and updates
 * useSearchParams on native pushState and replaceState.
 */

const DEPTH_KEY = "tsohHubDepth";

/** "url" when the entry below the Hub's first push already had the Hub open (a deep link). */
const BASE_KEY = "tsohHubBase";

/** How many Hub entries are at or below the current one (0 = opened by URL, or closed). */
export function hubDepth(): number {
  const state = window.history.state as Record<string, unknown> | null;
  const depth = Number(state?.[DEPTH_KEY]);
  return Number.isFinite(depth) && depth > 0 ? depth : 0;
}

function hubBase(): "url" | "page" {
  const state = window.history.state as Record<string, unknown> | null;
  if (hubDepth() === 0) return parseHub(window.location.search) ? "url" : "page";
  return state?.[BASE_KEY] === "url" ? "url" : "page";
}

/**
 * Get Help in a page that loaded Google's tags: load the page fresh instead,
 * so Get Help runs in a document without them (spec §9.5). True when it did.
 */
function leaveTagsBehind(state: HubState): boolean {
  if (state.action !== "help" || !googleTagsLoaded()) return false;
  // Come back to the same spot: the fresh page puts itself where the visitor was.
  try {
    window.sessionStorage.setItem(RETURN_KEY, JSON.stringify({ path: window.location.pathname, y: Math.round(window.scrollY) }));
  } catch {
    // No storage: the page just opens at the top.
  }
  window.location.assign(urlFor(state));
  return true;
}

const RETURN_KEY = "tsoh:hub:return";

/**
 * After Get Help's fresh page load, scroll the page behind the Hub back to
 * where the visitor was, so it reads as opening in place. The page may still
 * be streaming in, so wait (up to two seconds) until it's tall enough.
 */
export function restoreScrollAfterReload() {
  let target: { path: string; y: number } | null = null;
  try {
    const raw = window.sessionStorage.getItem(RETURN_KEY);
    window.sessionStorage.removeItem(RETURN_KEY);
    target = raw ? (JSON.parse(raw) as { path: string; y: number }) : null;
  } catch {
    return;
  }
  if (!target || target.path !== window.location.pathname || !Number.isFinite(target.y) || target.y <= 0) return;
  const y = target.y;
  const started = performance.now();
  const attempt = () => {
    const room = document.documentElement.scrollHeight - window.innerHeight;
    if (room >= y || performance.now() - started > 2000) window.scrollTo({ top: Math.min(y, room), behavior: "instant" });
    else requestAnimationFrame(attempt);
  };
  requestAnimationFrame(attempt);
}

function urlFor(state: HubState | null): string {
  return `${window.location.pathname}${hubSearch(state, window.location.search)}`;
}

let opener: HTMLElement | null = null;

/** The element that opened the Hub, so focus can return to it on close. */
export function takeOpener(): HTMLElement | null {
  const element = opener;
  opener = null;
  return element?.isConnected ? element : null;
}

/** Open the Hub or move to a new step: a new history entry. */
export function pushHub(state: HubState) {
  if (leaveTagsBehind(state)) return;
  window.history.pushState({ [DEPTH_KEY]: hubDepth() + 1, [BASE_KEY]: hubBase() }, "", urlFor(state));
}

/** Change the Hub state without a new entry (door switches, normalization). */
export function replaceHub(state: HubState) {
  if (leaveTagsBehind(state)) return;
  window.history.replaceState({ [DEPTH_KEY]: hubDepth(), [BASE_KEY]: hubBase() }, "", urlFor(state));
}

function go(delta: number): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      window.removeEventListener("popstate", done);
      resolve();
    };
    window.addEventListener("popstate", done);
    window.history.go(delta);
    // Some browsers skip popstate for a same-document traversal that changes nothing.
    window.setTimeout(done, 1000);
  });
}

/** Finish a flow: collapse its entries into one completion entry. */
export async function completeHub(state: HubState) {
  const depth = hubDepth();
  const base = hubBase();
  // Opened from a page: keep one Hub entry above it. Opened by a URL: take over that entry too.
  const target = base === "url" ? 0 : Math.min(depth, 1);
  if (depth > target) await go(-(depth - target));
  window.history.replaceState({ [DEPTH_KEY]: target, [BASE_KEY]: base }, "", urlFor(state));
}

/** Close the Hub, keeping UTMs and every other non-Hub parameter. */
export async function closeHub() {
  const depth = hubDepth();
  const base = hubBase();
  if (depth > 0) await go(-depth);
  // Opened by a URL: the entry we're back on still has the Hub open, so clear it in place.
  if (depth === 0 || base === "url") window.history.replaceState({ [DEPTH_KEY]: 0 }, "", urlFor(null));
}

/**
 * A Hub link's click: open the Hub in place, keeping the page's UTMs and
 * remembering the opener for focus. Modifier clicks and new tabs fall
 * through to the real link, which works on its own.
 */
export function handleHubLinkClick(event: MouseEvent | React.MouseEvent<HTMLElement>, state: HubState) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const target = event.currentTarget as HTMLElement | null;
  if (target?.getAttribute("target") === "_blank") return;
  event.preventDefault();
  opener = target;
  pushHub(state);
}
