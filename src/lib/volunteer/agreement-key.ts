/** A new library entry's key from its name: a lowercase slug, unique among the keys already used. */
export function agreementKey(name: string, taken: readonly string[]): string {
  let base = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 36);
  if (!/^[a-z]/.test(base)) base = `agreement_${base}`.replace(/_+$/, "");
  if (base.length < 2) base = "agreement";
  let key = base;
  for (let n = 2; taken.includes(key); n++) key = `${base}_${n}`;
  return key;
}
