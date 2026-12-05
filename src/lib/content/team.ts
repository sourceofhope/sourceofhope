/*
 * Who appears on the team page, and in what order (design review
 * 2026-12-01). Leadership groups come first in a fixed order: Executive
 * Board, Directors Board, Staff (a separate "Chief of Staff" group belongs
 * to Staff). Then the Emerging Professionals cohorts.
 *
 * Only current people are shown. Staff mark them with "Show on the team
 * page" in Sanity; until anyone has used that switch, current means: the
 * newest cohort only, and nobody whose title ends in a past year
 * ("Chief of Staff 2017-2023").
 */

export type ArrangeableMember = { name: string; title: string | null; current?: boolean | null };
export type ArrangeableGroup<M extends ArrangeableMember> = { slug: string; name: string; description: string | null; members: M[] };

const LEADERSHIP = [/^executive/i, /^director/i, /^(staff|chief of staff)$/i];
const SEASONS: Record<string, number> = { winter: 0, spring: 1, summer: 2, fall: 3 };

function leadershipRank(name: string): number {
  const index = LEADERSHIP.findIndex((pattern) => pattern.test(name.trim()));
  return index === -1 ? Number.POSITIVE_INFINITY : index;
}

/** A cohort's term as a sortable number (2026 summer → 2026*4+2), or null for non-cohort groups. */
export function cohortTerm(name: string): number | null {
  const year = /\b(20\d{2})\b/.exec(name)?.[1];
  if (!year) return null;
  const season = Object.entries(SEASONS).find(([key]) => name.toLowerCase().includes(key))?.[1] ?? 0;
  return Number(year) * 4 + season;
}

/** "Chief of Staff 2017-2023" ended before this year: a former role. */
export function isFormerTitle(title: string | null, now: Date): boolean {
  const range = title ? /\b(19|20)\d{2}\s*[-–]\s*((?:19|20)\d{2})\b/.exec(title) : null;
  return range ? Number(range[2]) < now.getUTCFullYear() : false;
}

export function arrangeTeam<M extends ArrangeableMember>(groups: readonly ArrangeableGroup<M>[], now: Date): ArrangeableGroup<M>[] {
  // Fold a "Chief of Staff" group into Staff.
  const merged = new Map<string, ArrangeableGroup<M>>();
  for (const group of groups) {
    const isStaff = /^(staff|chief of staff)$/i.test(group.name.trim());
    const key = isStaff ? "staff" : group.slug || group.name;
    const existing = merged.get(key);
    if (existing) existing.members.push(...group.members);
    else merged.set(key, { ...group, slug: isStaff ? "staff" : group.slug, name: isStaff ? "Staff" : group.name, members: [...group.members] });
  }
  const all = [...merged.values()];

  const switchInUse = all.some((g) => g.members.some((m) => m.current !== undefined && m.current !== null));
  const terms = all.map((g) => cohortTerm(g.name)).filter((term): term is number => term !== null && all.some((g) => cohortTerm(g.name) === term && g.members.length > 0));
  const newestTerm = terms.length ? Math.max(...terms) : null;

  const shown = all
    .map((group) => {
      const term = cohortTerm(group.name);
      const members = group.members.filter((m) => {
        if (switchInUse) return m.current === true;
        if (term !== null && term !== newestTerm) return false;
        return !isFormerTitle(m.title, now);
      });
      return { ...group, members };
    })
    .filter((group) => group.members.length > 0);

  return shown.sort((a, b) => {
    const [la, lb] = [leadershipRank(a.name), leadershipRank(b.name)];
    if (la !== lb) return la - lb;
    const [ta, tb] = [cohortTerm(a.name), cohortTerm(b.name)];
    if (ta !== tb) return (tb ?? -1) - (ta ?? -1);
    return a.name.localeCompare(b.name);
  });
}
