import "server-only";
import { FALLBACK_PROGRAMS } from "@/content/programs";
import { sendEmail } from "@/lib/email/send";
import { GiftReceiptEmail, giftReceiptSubject } from "@/lib/email/templates/gift-receipt";
import { issueLink } from "@/lib/links/tokens";
import { postgresGivingRepo, type GivingRepo, type PaymentRow } from "./repo";

/** "Where it's needed most" or the program's name, as donors chose it. */
export function designationLabel(designation: string | null): string {
  if (!designation || designation === "general") return "Where it's needed most";
  return FALLBACK_PROGRAMS.find((p) => p.key === designation)?.name ?? "Where it's needed most";
}

const MANAGE_LINK_DAYS = 7;

/** TSOH's receipt for one succeeded payment (02 §6.1). Monthly receipts carry a fresh manage link. */
export async function sendGiftReceipt(payment: PaymentRow, repo: GivingRepo = postgresGivingRepo()): Promise<void> {
  const person = payment.person_id ? await repo.findPerson(payment.person_id) : null;
  if (!person?.email) return;
  const subscription = payment.subscription_id ? await repo.findSubscriptionById(payment.subscription_id) : null;
  const kind = payment.kind === "sponsor_invoice" ? "business" : payment.kind === "subscription_invoice" ? "monthly" : "once";
  const manageUrl =
    subscription && subscription.status !== "canceled"
      ? await issueLink({
          purpose: "subscription_manage",
          subjectType: "subscription",
          subjectId: subscription.id,
          expiresAt: new Date(Date.now() + MANAGE_LINK_DAYS * 86_400_000),
        })
      : null;
  const amount = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(payment.amount_cents / 100);
  const date = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "America/Chicago" }).format(new Date());

  await sendEmail({
    to: person.email,
    subject: giftReceiptSubject(kind),
    tag: "gift-receipt",
    body: GiftReceiptEmail({
      firstName: person.first_name,
      kind,
      amount,
      date,
      designation: designationLabel(subscription?.designation ?? payment.designation),
      tribute: payment.tribute_type && payment.tribute_name ? { type: payment.tribute_type, name: payment.tribute_name } : null,
      businessName: subscription?.business_name ?? null,
      manageUrl,
    }),
  });
}
