import { ORGANIZATION } from "@/content/organization";
import { EmailButton, EmailHeading, EmailLayout, EmailText } from "../layout";

/*
 * TSOH's receipt for a gift or sponsorship payment (02 §6.1), sent instead
 * of Stripe's default receipt. It always carries the IRS acknowledgment in
 * English: legal name, EIN, amount, date, and that no goods or services
 * were provided.
 */

export type GiftReceiptProps = {
  firstName: string;
  kind: "once" | "monthly" | "business";
  amount: string;
  date: string;
  designation: string;
  tribute: { type: "honor" | "memory"; name: string } | null;
  businessName?: string | null;
  /** Monthly gifts and sponsorships: the Customer Portal link (02 §6). */
  manageUrl?: string | null;
};

export function giftReceiptSubject(kind: GiftReceiptProps["kind"]): string {
  if (kind === "monthly") return "Your monthly gift receipt";
  if (kind === "business") return "Your Community Sponsor receipt";
  return "Your gift receipt";
}

export function GiftReceiptEmail({ firstName, kind, amount, date, designation, tribute, businessName, manageUrl }: GiftReceiptProps) {
  const what = kind === "monthly" ? "monthly gift" : kind === "business" ? "Community Sponsor payment" : "gift";
  return (
    <EmailLayout lang="en-US" preview={`Thank you for your ${what} of ${amount}.`} reason={`You're getting this receipt because you gave to ${ORGANIZATION.name} at thesourceofhope.org.`}>
      <EmailHeading>Thank you, {firstName}</EmailHeading>
      <EmailText>
        Your {what} of {amount} on {date} helps us serve families across Dallas–Fort Worth.
      </EmailText>
      <EmailText>
        Amount: {amount}
        <br />
        Date: {date}
        <br />
        Directed to: {designation}
        {tribute ? (
          <>
            <br />
            {tribute.type === "honor" ? "In honor of" : "In memory of"}: {tribute.name}
          </>
        ) : null}
        {businessName ? (
          <>
            <br />
            Business: {businessName}
          </>
        ) : null}
      </EmailText>
      <EmailText>
        {ORGANIZATION.name} is a tax-exempt 501(c)(3) organization, EIN {ORGANIZATION.ein}. No goods or services were provided in exchange for this
        contribution. Please keep this receipt for your tax records.
      </EmailText>
      {manageUrl ? (
        <>
          <EmailText>Manage or cancel your {kind === "business" ? "sponsorship" : "monthly gift"} any time:</EmailText>
          <EmailButton href={manageUrl}>{kind === "business" ? "Manage your sponsorship" : "Manage your monthly gift"}</EmailButton>
          <EmailText>
            Or open this link: {manageUrl}
            <br />
            The link works for 7 days. Every receipt brings a new one.
          </EmailText>
        </>
      ) : null}
    </EmailLayout>
  );
}
