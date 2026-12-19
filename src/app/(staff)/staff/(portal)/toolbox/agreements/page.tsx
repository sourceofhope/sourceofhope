import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { BackLinkRow } from "@/components/layout/page-header";
import { PortalPage } from "@/components/layout/portal-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Disclosure } from "@/components/ui/accordion";
import { Heading } from "@/components/ui/heading";
import { AgreementForm, NEW_AGREEMENT } from "@/features/portal/agreement-form";
import { listTemplates } from "@/lib/docusign/client";
import { requirePermissionPage } from "@/lib/auth/guard";
import { createLogger } from "@/lib/platform/log";
import { listAgreementTemplates } from "@/lib/volunteer/agreement-library";
import { isDocuSignConfigured } from "@/lib/volunteer/docusign-config";
import { docuSignConfig } from "@/lib/volunteer/signing";

export const metadata: Metadata = { title: "Agreements" };

const log = createLogger("portal.agreements");

/** The DocuSign account's templates, or null when DocuSign isn't connected or can't be reached (ids are typed in then). */
async function accountTemplates(): Promise<{ id: string; name: string }[] | null> {
  if (!isDocuSignConfigured()) return null;
  try {
    const config = await docuSignConfig();
    return config ? await listTemplates(config) : null;
  } catch (error) {
    log.error("docusign templates failed", { error });
    return null;
  }
}

/*
 * /staff/toolbox/agreements (design review 2026-12-12): the library of
 * agreements events can require, each one of the organization's DocuSign
 * templates. agreements.manage; every change is audited.
 */
export default async function AgreementsPage() {
  await requirePermissionPage("agreements.manage");
  const t = await getTranslations("Staff.toolbox");
  const ta = await getTranslations("Staff.toolbox.agreements");
  const [entries, templates] = await Promise.all([listAgreementTemplates(), accountTemplates()]);
  const templateName = (id: string | null) => (id ? (templates?.find((tpl) => tpl.id === id)?.name ?? id) : null);

  return (
    <PortalPage title={ta("title")} lead={ta("lead")}>
      <div>
        <BackLinkRow href="/staff/toolbox" label={t("back")} />
      </div>
      {templates === null ? <Alert tone="info">{ta(isDocuSignConfigured() ? "unreachable" : "notConnected")}</Alert> : null}

      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {entries.map((entry) => (
          <li key={entry.id} className="flex flex-col gap-3 rounded-lg border border-line p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <Heading level={2} size="xl">
                  {entry.name}
                </Heading>
                <p className="m-0 text-sm text-ink-soft">
                  {[templateName(entry.docusignTemplateId) ?? ta("usesSetting"), ta("validFor", { months: entry.validMonths }), entry.minorTemplateId ? ta("hasMinor") : null].filter(Boolean).join(" · ")}
                </p>
              </div>
              <span className="flex flex-wrap gap-2">
                {entry.alwaysRequired ? <Badge tone="info">{ta("everyone")}</Badge> : null}
                {entry.active ? null : <Badge tone="neutral">{ta("inactive")}</Badge>}
              </span>
            </div>
            <Disclosure label={ta("edit", { name: entry.name })}>
              <AgreementForm
                templates={templates}
                initial={{
                  id: entry.id,
                  name: entry.name,
                  docusignTemplateId: entry.docusignTemplateId ?? "",
                  minorTemplateId: entry.minorTemplateId ?? "",
                  validMonths: entry.validMonths,
                  alwaysRequired: entry.alwaysRequired,
                  active: entry.active,
                }}
              />
            </Disclosure>
          </li>
        ))}
      </ul>

      <section aria-labelledby="add-agreement" className="flex flex-col gap-4 rounded-lg border border-line p-5">
        <Heading level={2} size="xl" id="add-agreement">
          {ta("addTitle")}
        </Heading>
        <AgreementForm templates={templates} initial={NEW_AGREEMENT} />
      </section>
    </PortalPage>
  );
}
