import { EmailHeading, EmailLayout, EmailText } from "../layout";

/* Staff alert when a scheduled job fails (02 §11). Staff-facing, English. */
export function JobFailedEmail({ job, error }: { job: string; error: string }) {
  return (
    <EmailLayout lang="en-US" preview={`The ${job} job failed.`} reason="You get these alerts because you handle the website's operations at The Source of Hope.">
      <EmailHeading>The {job} job failed</EmailHeading>
      <EmailText>It will try again on its next run. If this keeps happening, the site&apos;s developers should look at it.</EmailText>
      <EmailText>Error: {error}</EmailText>
    </EmailLayout>
  );
}
