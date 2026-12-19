export type ScanResult =
  | { kind: "portal"; path: string }
  | { kind: "link"; url: string }
  | { kind: "text"; text: string };

/** What a scanned code is: a Staff Portal page here (opened in place), another link, or plain text. */
export function readCode(raw: string, origin: string): ScanResult {
  try {
    const url = new URL(raw);
    if (url.origin === origin && url.pathname.startsWith("/staff"))
      return {
        kind: "portal",
        path: `${url.pathname}${url.search}${url.hash}`,
      };
    if (url.protocol === "https:" || url.protocol === "http:")
      return { kind: "link", url: url.toString() };
  } catch {
    // Not a URL.
  }
  return { kind: "text", text: raw };
}
