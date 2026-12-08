import { ORGANIZATION } from "@/content/organization";
import { EmailButton, EmailHeading, EmailLayout, EmailText } from "../layout";
import type { EventLine } from "./volunteer";

/*
 * Reminder and cutoff emails (slice 6.4, 02 §5.4): plain, dated, one action.
 */

export function AgreementReminderEmail({ kind, names, event, url, cutoff, action }: { kind: "weekly" | "final"; names: string; event: EventLine; url: string; cutoff: string; action: "sign" | "finish" | "guardian" }) {
  const label = action === "sign" ? "Sign your agreement" : action === "guardian" ? "Review and sign" : "Finish your sign-up";
  return (
    <EmailLayout
      lang="en-US"
      preview={kind === "final" ? `Last reminder: ${label.toLowerCase()} by ${cutoff}.` : `Reminder: ${label.toLowerCase()} by ${cutoff}.`}
      reason="You signed up to volunteer at thesourceofhope.org, or someone signed you up."
    >
      <EmailHeading>{kind === "final" ? "Last reminder" : "Reminder"}: {label.toLowerCase()}</EmailHeading>
      <EmailText>
        {event.title}
        <br />
        {event.when}
      </EmailText>
      <EmailText>
        {names} still {action === "sign" ? "needs a signed volunteer agreement" : "needs to finish signing up"}. Please do it by {cutoff}, or the place is released.
      </EmailText>
      <EmailButton href={url}>{label}</EmailButton>
      <EmailText>Or open this link: {url}</EmailText>
    </EmailLayout>
  );
}

export function CutoffNoticeEmail({ firstName, removed, cascaded, event }: { firstName: string; removed: string[]; cascaded: string[]; event: EventLine }) {
  return (
    <EmailLayout lang="en-US" preview={`Sign-up released for ${event.title}.`} reason="You signed up to volunteer at thesourceofhope.org, or someone signed you up.">
      <EmailHeading>Your place was released, {firstName}</EmailHeading>
      <EmailText>
        {event.title}
        <br />
        {event.when}
      </EmailText>
      <EmailText>The volunteer agreement wasn&apos;t signed in time for {removed.join(", ")}, so the place went back to others.</EmailText>
      {cascaded.length ? <EmailText>{cascaded.join(", ")} also had to be removed, because they need an adult from their group on the same shift.</EmailText> : null}
      <EmailText>You&apos;re welcome to sign up for another event any time at thesourceofhope.org/events.</EmailText>
    </EmailLayout>
  );
}

/** Staff cancelled people from a party (slice 6.6); minors who needed them leave too, and the email says why. */
export function StaffCancelNoticeEmail({ firstName, cancelled, cascaded, event }: { firstName: string; cancelled: string[]; cascaded: string[]; event: EventLine }) {
  return (
    <EmailLayout lang="en-US" preview={`Sign-up cancelled for ${event.title}.`} reason="You signed up to volunteer at thesourceofhope.org, or someone signed you up.">
      <EmailHeading>A sign-up was cancelled, {firstName}</EmailHeading>
      <EmailText>
        {event.title}
        <br />
        {event.when}
      </EmailText>
      <EmailText>Our team cancelled the sign-up for {cancelled.join(", ")}.</EmailText>
      {cascaded.length ? <EmailText>{cascaded.join(", ")} also had to be removed, because they need an adult from their group on the same shift.</EmailText> : null}
      <EmailText>If this is a mistake, reply to this email or call {ORGANIZATION.phone.display} and we&apos;ll sort it out.</EmailText>
    </EmailLayout>
  );
}
