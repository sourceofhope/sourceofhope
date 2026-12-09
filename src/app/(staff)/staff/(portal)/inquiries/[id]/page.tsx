import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PortalPage } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import { Heading } from "@/components/ui/heading";
import { ExternalLink, TextLink } from "@/components/ui/link";
import { givingDate, INQUIRY_TONE } from "@/features/portal/giving-view";
import { InquiryEditor, NoteForm } from "@/features/portal/inquiry-controls";
import { formatTime } from "@/i18n/format";
import { requirePermissionPage } from "@/lib/auth/guard";
import { getInquiry, inquiryOwners } from "@/lib/giving/inquiry-queue";
import { tierNamer } from "@/lib/giving/portal";

export const metadata: Metadata = { title: "Inquiry" };

function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="m-0 grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map(([label, value]) => (
        <div key={label} className="flex flex-col gap-1">
          <dt className="text-sm text-ink-soft">{label}</dt>
          <dd className="m-0 font-semibold break-words text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/*
 * /staff/inquiries/:id (slice 7.2, inquiries.manage): who asked and how to
 * reach them, what they said, where they came from, and the status, owner
 * and notes. Status and owner changes and notes are audited.
 */
export default async function InquiryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requirePermissionPage("inquiries.manage", `/staff/inquiries/${id}`);
  const t = await getTranslations("Staff.inquiries");
  const inquiry = await getInquiry(id);
  if (!inquiry) notFound();
  const [owners, tierName] = await Promise.all([inquiryOwners(), tierNamer()]);
  const q = inquiry;
  const when = (iso: string) => `${givingDate(iso)} · ${formatTime(new Date(iso), "en-US")}`;

  const contact: [string, ReactNode][] = [];
  if (q.businessName) contact.push([t("detail.business"), q.businessName]);
  if (q.email) contact.push([t("detail.email"), <ExternalLink key="email" href={`mailto:${q.email}`}>{q.email}</ExternalLink>]);
  if (q.phone) contact.push([t("detail.phone"), <ExternalLink key="phone" href={`tel:${q.phone.replace(/[^\d+]/g, "")}`}>{q.phone}</ExternalLink>]);
  if (q.preferredContact) contact.push([t("detail.preferred"), t(`prefers.${q.preferredContact}`)]);
  if (q.tierKey) contact.push([t("detail.level"), tierName(q.tierKey)]);
  if (q.type === "business_sponsor" && q.logoListingConsent !== null) contact.push([t("detail.logo"), q.logoListingConsent ? t("detail.logoYes") : t("detail.logoNo")]);

  const a = q.attribution;
  const source = [a.source, a.medium, a.campaign, a.content].filter(Boolean).join(" · ");

  return (
    <PortalPage
      title={q.name ?? t("noName")}
      lead={
        <span className="flex flex-wrap items-center gap-3">
          <span>{t("detail.lead", { type: t(`type.${q.type}`), date: givingDate(q.createdAt) })}</span>
          <Badge tone={INQUIRY_TONE[q.status]}>{t(`status.${q.status}`)}</Badge>
          {q.closedAt ? <span>{t("detail.closedOn", { date: givingDate(q.closedAt) })}</span> : null}
        </span>
      }
      actions={<TextLink href="/staff/inquiries">{t("detail.back")}</TextLink>}
    >
      <section aria-labelledby="inquiry-contact" className="flex flex-col gap-4">
        <Heading level={2} size="xl" id="inquiry-contact">
          {t("detail.contact")}
        </Heading>
        <Facts items={contact} />
      </section>

      <section aria-labelledby="inquiry-message" className="flex flex-col gap-4">
        <Heading level={2} size="xl" id="inquiry-message">
          {t("detail.message")}
        </Heading>
        {q.message ? <p className="m-0 max-w-prose whitespace-pre-line text-ink">{q.message}</p> : <p className="m-0 text-ink-soft">{t("detail.noMessage")}</p>}
        <p className="m-0 text-sm text-ink-soft">
          {t("detail.source")}: {source || t("detail.direct")}
          {a.landingPath ? ` · ${t("detail.landing")}: ${a.landingPath}` : ""}
        </p>
      </section>

      <section aria-labelledby="inquiry-handling" className="flex flex-col gap-4">
        <Heading level={2} size="xl" id="inquiry-handling">
          {t("detail.handling")}
        </Heading>
        {/* Keyed on the saved values, so the form starts over from what the server settled on. */}
        <InquiryEditor key={`${q.status}:${q.ownerId}`} inquiryId={q.id} status={q.status} ownerId={q.ownerId} owners={owners} />
      </section>

      <section aria-labelledby="inquiry-notes" className="flex flex-col gap-4">
        <Heading level={2} size="xl" id="inquiry-notes">
          {t("detail.notes")}
        </Heading>
        {q.notes.length ? (
          <ol className="m-0 flex list-none flex-col gap-4 p-0">
            {q.notes.map((note) => (
              <li key={note.id} className="flex flex-col gap-1 border-l-4 border-line pl-4">
                <p className="m-0 whitespace-pre-line text-ink">{note.body}</p>
                <p className="m-0 text-sm text-ink-soft">{t("detail.noteBy", { name: note.author ?? t("detail.formerStaff"), date: when(note.createdAt) })}</p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="m-0 text-ink-soft">{t("detail.noNotes")}</p>
        )}
        <NoteForm inquiryId={q.id} />
      </section>
    </PortalPage>
  );
}
