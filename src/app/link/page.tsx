import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { UtilityTemplate } from "@/components/layout/templates";
import { LinkExchange } from "@/features/links/link-exchange";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Link");
  return { title: t("title"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

/*
 * Emailed links land here (02 §5.5): `/link#t=<token>`. The token stays in
 * the fragment, which browsers never send to servers; the page posts it to
 * /api/link/exchange and goes where the answer says.
 */
export default async function LinkPage() {
  const t = await getTranslations("Link");
  return (
    <UtilityTemplate title={t("title")}>
      <LinkExchange />
    </UtilityTemplate>
  );
}
