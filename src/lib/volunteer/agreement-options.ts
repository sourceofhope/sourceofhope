import "server-only";
import { listAgreementTemplates } from "./agreement-library";

/** The event editor's agreement choices: active library entries, plus any this event already uses. */
export async function editorAgreementOptions(selected: readonly string[] = []) {
  return (await listAgreementTemplates())
    .filter((entry) => entry.active || selected.includes(entry.key))
    .map((entry) => ({ key: entry.key, name: entry.name, always: entry.alwaysRequired }));
}
