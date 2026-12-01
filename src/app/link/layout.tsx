import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { fontVariables } from "../fonts";
import "../globals.css";

/*
 * Root layout for /link, where emailed links land (02 §5.5). Outside
 * [locale] so the address in every email stays the same; it only exchanges
 * the token and moves on, so it carries no site chrome and no analytics.
 */
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function LinkRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-US" className={fontVariables}>
      <body className="bg-surface font-sans text-ink antialiased">
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
