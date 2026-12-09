import { getTranslations } from "next-intl/server";
import { NavLink, TextLink } from "@/components/ui/link";
import { formatNumber } from "@/i18n/format";
import { PAGE_SIZE } from "@/lib/giving/ops";

/** Links between a section's list pages (Giving: Payments · Monthly & sponsors). */
export function SectionTabs({ label, items }: { label: string; items: { href: string; label: string; current: boolean }[] }) {
  return (
    <nav aria-label={label} className="border-b border-line print:hidden">
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
        {items.map((item) => (
          <li key={item.href}>
            <NavLink href={item.href} current={item.current}>
              {item.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** "Showing 51–100 of 230" with Previous and Next, keeping the list's filters. */
export async function Pager({ path, params, page, total }: { path: string; params: Record<string, string | null>; page: number; total: number }) {
  const t = await getTranslations("Staff.lists");
  if (total === 0) return null;
  const first = (page - 1) * PAGE_SIZE + 1;
  const last = Math.min(page * PAGE_SIZE, total);
  const href = (to: number) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
    if (to > 1) query.set("page", String(to));
    const qs = query.toString();
    return qs ? `${path}?${qs}` : path;
  };
  const n = (value: number) => formatNumber(value, "en-US");
  return (
    <nav aria-label={t("pages")} className="flex flex-wrap items-center justify-between gap-4 text-ink-soft">
      <p className="m-0">{t("showing", { first: n(first), last: n(last), total: n(total) })}</p>
      <div className="flex gap-6">
        {page > 1 ? <TextLink href={href(page - 1)}>{t("previous")}</TextLink> : null}
        {last < total ? <TextLink href={href(page + 1)}>{t("next")}</TextLink> : null}
      </div>
    </nav>
  );
}
