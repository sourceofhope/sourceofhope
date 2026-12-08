import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { BackLinkRow } from "@/components/layout/page-header";
import { PortalPage } from "@/components/layout/portal-shell";
import { Heading } from "@/components/ui/heading";
import { HandledButton, IntakeReviewActions } from "@/features/portal/intake-controls";
import { requirePermissionPage } from "@/lib/auth/guard";
import { hasPermission } from "@/lib/permissions";
import { intakeQueue, type IntakePerson } from "@/lib/volunteer/staff-ops";

export const metadata: Metadata = { title: "Eventbrite review queue" };

/*
 * /staff/volunteers/intake (slice 6.6, 02 §5.6): RSVPs that may be someone
 * already on file (merge or keep separate; nothing merges by itself), and
 * orders cancelled on Eventbrite still to be dealt with here.
 */
export default async function IntakePage() {
  const { staff } = await requirePermissionPage("volunteers.manage", "/staff/volunteers/intake");
  const t = await getTranslations("Staff.volunteers.intake");
  const queue = await intakeQueue({ withContact: hasPermission(staff, "volunteers.contact") });

  const person = (p: IntakePerson) => (
    <span className="flex flex-col gap-0.5">
      <span className="font-semibold text-ink">{p.name}</span>
      {p.email !== undefined && p.email ? <span className="text-sm">{p.email}</span> : null}
      <span className="text-sm text-ink-soft">{t("upcoming", { count: p.upcoming })}</span>
    </span>
  );

  return (
    <PortalPage title={t("title")} lead={t("lead")}>
      <div>
        <BackLinkRow href="/staff/volunteers" label={t("back")} />
      </div>
      <section aria-labelledby="matches" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <Heading level={2} size="xl" id="matches">
            {t("reviewsTitle")}
          </Heading>
          <p className="m-0 text-ink-soft">{t("reviewsLead")}</p>
        </div>
        {queue.reviews.length ? (
          <ul className="m-0 flex list-none flex-col gap-4 p-0">
            {queue.reviews.map((review) => (
              <li key={review.id} className="flex flex-col gap-4 rounded-lg border border-line p-4">
                <p className="m-0 text-sm text-ink-soft">{t("order", { order: review.orderId ?? "", event: review.eventTitle })}</p>
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="flex flex-col gap-2">
                    <p className="m-0 text-sm font-semibold text-muted">{t("imported")}</p>
                    {review.person ? person(review.person) : null}
                  </div>
                  <div className="flex flex-col gap-2">
                    <p className="m-0 text-sm font-semibold text-muted">{t("onFile")}</p>
                    <ul className="m-0 flex list-none flex-col gap-3 p-0">
                      {review.candidates.map((c) => (
                        <li key={c.id}>{person(c)}</li>
                      ))}
                    </ul>
                  </div>
                </div>
                <IntakeReviewActions reviewId={review.id} candidates={review.candidates.map((c) => ({ id: c.id, name: c.name }))} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-ink-soft">{t("reviewsEmpty")}</p>
        )}
      </section>

      <section aria-labelledby="cancelled" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <Heading level={2} size="xl" id="cancelled">
            {t("cancelledTitle")}
          </Heading>
          <p className="m-0 text-ink-soft">{t("cancelledLead")}</p>
        </div>
        {queue.cancelled.length ? (
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {queue.cancelled.map((order) => (
              <li key={order.orderId} className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-line p-4">
                <span className="flex flex-col gap-1">
                  <span className="font-semibold text-ink">{t("cancelledRow", { order: order.orderId, event: order.eventTitle, tickets: order.ticketCount })}</span>
                  {order.registrantName ? <span className="text-sm text-ink-soft">{t("cancelledWho", { name: order.registrantName, count: order.stillActive })}</span> : null}
                </span>
                <HandledButton orderId={order.orderId} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-ink-soft">{t("cancelledEmpty")}</p>
        )}
      </section>
    </PortalPage>
  );
}
