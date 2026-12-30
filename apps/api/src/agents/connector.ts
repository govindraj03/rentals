import type { HubProfile } from '@prisma/client';
import { plain } from '../matches/matches.service';

/** The parts of someone's hub details that this compares. */
export type Shared = Pick<HubProfile, 'city' | 'area' | 'workArea' | 'company' | 'college' | 'homeState'>;
export const TIES = ['company', 'college', 'homeState'] as const;
export type Tie = (typeof TIES)[number];

/**
 * What two people have in common, worked out here from what each of them chose to share. It asks nobody else.
 * Without a shared company, college or home state there is nothing to suggest, so they aren't shown to each other.
 */
export function connect(me: Shared, them: Shared) {
  const same: Tie[] = TIES.filter((k) => plain(me[k]) !== '' && plain(me[k]) === plain(them[k]));
  const here = me.city === them.city;
  const list: [boolean, number, string][] = [
    [same.includes('company'), 4, `Works at ${them.company} too`], [same.includes('college'), 4, `Went to ${them.college} too`], [same.includes('homeState'), 2, `From ${them.homeState} too`],
    [here && me.area === them.area, 2, `Also lives in ${them.area}`], [here && !!me.workArea && me.workArea === them.workArea, 2, `Also works in ${them.workArea}`],
  ];
  const yes = list.filter(([ok]) => ok);
  return { same, score: yes.reduce((n, [, points]) => n + points, 0), reasons: yes.map(([, , words]) => words) };
}

/** Where people like me live: for each thing we share, the areas with the most of them. */
export function whereTheyLive(me: Shared, people: { area: string; same: Tie[] }[]) {
  return TIES.flatMap((tie) => {
    const areas = new Map<string, number>();
    for (const p of people) if (p.same.includes(tie)) areas.set(p.area, (areas.get(p.area) ?? 0) + 1);
    const top = [...areas].map(([area, count]) => ({ area, count })).sort((a, b) => b.count - a.count || a.area.localeCompare(b.area)).slice(0, 3);
    return top.length ? [{ tie, name: me[tie]!, areas: top }] : [];
  });
}
