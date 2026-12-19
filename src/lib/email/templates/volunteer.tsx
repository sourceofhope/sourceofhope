import { EmailButton, EmailHeading, EmailInlineImage, EmailLayout, EmailText } from "../layout";

/*
 * Volunteer sign-up emails (slice 6.2, spec §9.6). Plain, dated, one action
 * each. Every link is single-purpose and expires (02 §5.5).
 */

export type EventLine = { title: string; when: string; where: string | null };

function EventSummary({ event, shifts }: { event: EventLine; shifts: string[] }) {
  return (
    <EmailText>
      {event.title}
      <br />
      {event.when}
      {event.where ? (
        <>
          <br />
          {event.where}
        </>
      ) : null}
      {shifts.length ? (
        <>
          <br />
          Shifts: {shifts.join(", ")}
        </>
      ) : null}
    </EmailText>
  );
}

/** To the person who signed up: what happens next, and the one link to manage it. */
export function SignupConfirmationEmail({
  firstName,
  event,
  people,
  signUrl,
  manageUrl,
  cutoff,
  checkInImage,
}: {
  firstName: string;
  event: EventLine;
  people: { name: string; shifts: string[]; status: "signs_now" | "emailed" | "confirmed"; email?: string | null }[];
  signUrl: string | null;
  manageUrl: string;
  cutoff: string;
  /** The party's check-in QR, sent inline (design review 2026-12-12). */
  checkInImage?: string;
}) {
  const needSigning = people.filter((p) => p.status === "signs_now");
  const emailed = people.filter((p) => p.status === "emailed");
  return (
    <EmailLayout lang="en-US" preview={`You're signed up for ${event.title}.`} reason="You signed up to volunteer at thesourceofhope.org.">
      <EmailHeading>You&apos;re signed up, {firstName}</EmailHeading>
      <EventSummary event={event} shifts={[]} />
      {people.map((p) => (
        <EmailText key={p.name}>
          {p.name}: {p.shifts.join(", ")}
          {p.status === "confirmed" ? " (all set)" : ""}
        </EmailText>
      ))}
      {needSigning.length && signUrl ? (
        <>
          <EmailText>
            Sign the volunteer agreement for {needSigning.map((p) => p.name).join(", ")} by {cutoff}. Sign-ups without a signed agreement are removed then.
          </EmailText>
          <EmailButton href={signUrl}>Sign your agreement</EmailButton>
          <EmailText>Or open this link: {signUrl}</EmailText>
        </>
      ) : null}
      {needSigning.length && !signUrl ? <EmailText>We&apos;ll email the volunteer agreement for {needSigning.map((p) => p.name).join(", ")} to sign before {cutoff}.</EmailText> : null}
      {emailed.length ? <EmailText>We emailed {emailed.map((p) => p.name).join(", ")} to finish their own sign-up by {cutoff}.</EmailText> : null}
      {checkInImage ? (
        <>
          <EmailText>Show this code at the door and we&apos;ll check in your whole group at once. It&apos;s on your manage page too.</EmailText>
          <EmailInlineImage contentId={checkInImage} alt="Your group's check-in code" size={180} />
        </>
      ) : null}
      <EmailText>See who&apos;s coming, change shifts or cancel: {manageUrl}</EmailText>
    </EmailLayout>
  );
}

/** To an adult someone added to their group: confirm your details and sign. */
export function CompleteSignupEmail({ firstName, addedBy, event, shifts, url, cutoff }: { firstName: string; addedBy: string; event: EventLine; shifts: string[]; url: string; cutoff: string }) {
  return (
    <EmailLayout lang="en-US" preview={`${addedBy} signed you up for ${event.title}. Finish by ${cutoff}.`} reason={`${addedBy} added you to their volunteer group at thesourceofhope.org.`}>
      <EmailHeading>Finish your sign-up, {firstName}</EmailHeading>
      <EmailText>{addedBy} signed you up to volunteer with them.</EmailText>
      <EventSummary event={event} shifts={shifts} />
      <EmailText>Confirm your details and sign the volunteer agreement by {cutoff}, or your place is released.</EmailText>
      <EmailButton href={url}>Finish your sign-up</EmailButton>
      <EmailText>Or open this link: {url}</EmailText>
    </EmailLayout>
  );
}

/** After an Eventbrite RSVP (slice 6.5): the RSVP holds no shift, so finish here. */
export function FinishRsvpEmail({ firstName, event, partySize, url, cutoff }: { firstName: string; event: EventLine; partySize: number; url: string; cutoff: string }) {
  return (
    <EmailLayout lang="en-US" preview={`Thanks for your RSVP. Choose your shift by ${cutoff} to keep your place.`} reason="You RSVP'd on Eventbrite to volunteer with The Source of Hope.">
      <EmailHeading>Thanks for your RSVP, {firstName}</EmailHeading>
      <EmailText>Your RSVP on Eventbrite doesn&apos;t hold a shift yet. Choose your shift{partySize > 1 ? `, tell us who's coming with you (${partySize} in your group)` : ""} and sign the volunteer agreement here.</EmailText>
      <EventSummary event={event} shifts={[]} />
      <EmailText>Please finish by {cutoff}. If you don&apos;t, the RSVP is released.</EmailText>
      <EmailButton href={url}>Finish your sign-up</EmailButton>
      <EmailText>Or open this link: {url}</EmailText>
    </EmailLayout>
  );
}

/** To a parent or guardian outside the group: review the minor's sign-up and sign for them. */
export function GuardianSignupEmail({ minorName, addedBy, event, shifts, url, cutoff }: { minorName: string; addedBy: string; event: EventLine; shifts: string[]; url: string; cutoff: string }) {
  return (
    <EmailLayout lang="en-US" preview={`${minorName} is signed up to volunteer. A parent or guardian needs to sign by ${cutoff}.`} reason={`${addedBy} gave your email as ${minorName}'s parent or guardian.`}>
      <EmailHeading>{minorName} needs your OK to volunteer</EmailHeading>
      <EmailText>
        {addedBy} signed up {minorName} to volunteer. Because {minorName} is under 18, a parent or guardian signs the volunteer agreement.
      </EmailText>
      <EventSummary event={event} shifts={shifts} />
      <EmailText>Please review and sign by {cutoff}, or the place is released.</EmailText>
      <EmailButton href={url}>Review and sign</EmailButton>
      <EmailText>Or open this link: {url}</EmailText>
    </EmailLayout>
  );
}
