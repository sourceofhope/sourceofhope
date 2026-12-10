"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import {
  CalendarDaysIcon,
  ChartBarIcon,
  HandRaisedIcon,
  ClipboardDocumentListIcon,
  GiftIcon,
  InboxIcon,
  HomeIcon,
  LinkIcon,
  PuzzlePieceIcon,
  ShieldCheckIcon,
  ShoppingBagIcon,
  UsersIcon,
} from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import { Heading } from "@/components/ui/heading";
import { NavLink } from "@/components/ui/link";
import { SkipLink } from "@/components/ui/skip-link";
import { usePathname } from "@/i18n/navigation";

const ICONS = {
  home: HomeIcon,
  calendar: CalendarDaysIcon,
  hand: HandRaisedIcon,
  link: LinkIcon,
  gift: GiftIcon,
  inbox: InboxIcon,
  bag: ShoppingBagIcon,
  chart: ChartBarIcon,
  users: UsersIcon,
  log: ClipboardDocumentListIcon,
  plug: PuzzlePieceIcon,
  shield: ShieldCheckIcon,
} as const;

export type PortalNavItem = {
  href: string;
  label: string;
  icon: keyof typeof ICONS;
};

function isCurrent(pathname: string, href: string, all: PortalNavItem[]) {
  const matches = all.filter(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
  );
  const best = matches.sort((a, b) => b.href.length - a.href.length)[0];
  return best?.href === href;
}

/**
 * PortalShell: the Staff Portal around a page (spec §15). A top bar with the
 * person's name and Sign out, a sidebar with only the sections they can use,
 * and the page's `<main>`. Same tokens as the public site, denser.
 */
export function PortalShell({
  name,
  nav,
  children,
}: {
  name: string;
  nav: PortalNavItem[];
  children: ReactNode;
}) {
  const t = useTranslations("Staff.shell");
  const pathname = usePathname();
  return (
    <div className="flex min-h-svh flex-col bg-surface">
      <SkipLink />
      <header className="border-b border-line bg-surface-inverse text-on-inverse print:hidden">
        <div className="mx-auto flex max-w-page flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-6">
          <p className="m-0 font-heading text-lg font-bold">{t("brand")}</p>
          <div className="flex items-center gap-3">
            <span className="text-sm text-on-inverse-muted">
              {t("signedInAs", { name })}
            </span>
            <form action="/staff/sign-out" method="post">
              <Button
                type="submit"
                variant="secondary"
                size="sm"
                surface="inverse"
              >
                {t("signOut")}
              </Button>
            </form>
          </div>
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-page flex-1 flex-col md:flex-row">
        <nav
          aria-label={t("nav")}
          className="shrink-0 border-b border-line px-2 py-3 md:w-60 md:border-r md:border-b-0 md:py-6 print:hidden"
        >
          <ul className="m-0 flex list-none gap-1 overflow-x-auto p-0 md:flex-col">
            {nav.map(({ href, label, icon }) => {
              const Icon = ICONS[icon];
              return (
                <li key={href} className="shrink-0">
                  <NavLink
                    href={href}
                    size="sidebar"
                    current={isCurrent(pathname, href, nav)}
                  >
                    <Icon aria-hidden="true" />
                    {label}
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </nav>
        <main
          id="main"
          tabIndex={-1}
          className="min-w-0 flex-1 px-4 py-6 outline-none md:px-8 md:py-8 print:p-0"
        >
          {children}
        </main>
      </div>
    </div>
  );
}

/** A portal page's heading row: one h1, an optional lead and actions (spec §15: list → detail pages). */
export function PortalPage({
  title,
  lead,
  actions,
  children,
}: {
  title: string;
  lead?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-8 print:gap-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <Heading level={1} size="3xl">
            {title}
          </Heading>
          {lead ? <div className="text-ink-soft">{lead}</div> : null}
        </div>
        {actions ? <div className="flex flex-wrap gap-3 print:hidden">{actions}</div> : null}
      </div>
      {children}
    </div>
  );
}
