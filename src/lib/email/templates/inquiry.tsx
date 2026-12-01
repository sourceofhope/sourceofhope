import { EmailHeading, EmailLayout, EmailText } from "../layout";

/* Staff notice for a planned-giving or sponsor inquiry (slices 4.5, 4.6). Staff-facing, English. */
export function InquiryNotificationEmail({
  kind,
  name,
  email,
  phone,
  preferredContact,
  businessName,
  tier,
  logoConsent,
  message,
  portalUrl,
}: {
  kind: "planned_giving" | "business_sponsor";
  name: string;
  email: string;
  phone: string | null;
  preferredContact: "email" | "phone";
  businessName?: string | null;
  tier?: string | null;
  logoConsent?: boolean | null;
  message: string | null;
  portalUrl: string;
}) {
  const what = kind === "planned_giving" ? "planned giving" : "Community Sponsors";
  return (
    <EmailLayout lang="en-US" preview={`New ${what} inquiry from ${name}`} reason="Someone asked to talk with TSOH through the Give section of thesourceofhope.org.">
      <EmailHeading>New {what} inquiry</EmailHeading>
      <EmailText>
        From {name} ({email}){phone ? `, ${phone}` : ""}. Prefers: {preferredContact === "phone" ? "a phone call" : "email"}.
      </EmailText>
      {businessName ? (
        <EmailText>
          Business: {businessName}
          {tier ? ` · Interested in: ${tier}` : ""}
          {logoConsent ? " · OK to list their logo" : ""}
        </EmailText>
      ) : null}
      {message
        ? message.split(/\n+/).map((line, i) => (
            // Lines of one message, in order; the index is their identity.
            <EmailText key={i}>{line}</EmailText>
          ))
        : null}
      <EmailText>Follow up in the Staff Portal: {portalUrl}</EmailText>
    </EmailLayout>
  );
}
