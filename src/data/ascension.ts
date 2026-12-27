import { BOSS } from './bosses';
import { FOES } from './enemies';

/** Cumulative. Each level also adds eight percent of the original health. */
export const ASCENSION = [
  { text: 'Elites move 25% faster', eliteSpeed: 1.25 },
  { text: 'Wave repairs restore half as much', repair: 0.5 },
  { text: 'Bombers fire every 2.5 seconds', boltTicks: 150 },
  { text: 'Menders heal twice as often', healTicks: 30 },
  { text: 'Boss warnings are 15 ticks shorter', warningCut: 15 },
  { text: 'Wardens recharge in two seconds', shieldTicks: 120 },
  { text: 'Splitter young have twice the health', childHp: 2 },
  { text: 'Boss hits deal 25% more damage', bossDamage: 1.25 },
  { text: 'Weavers zigzag twice as fast', weaveSpeed: 2 },
  { text: 'Overtime escorts arrive after 20 seconds', overtime: 1200 },
] as const;

export const ASCENSION_HP = 0.08;

export function ascensionRules(level: number) {
  const rules = {
    hp: 1 + ASCENSION_HP * level, eliteSpeed: 1, repair: 1, boltTicks: FOES.boltTicks,
    healTicks: FOES.healTicks, warningCut: 0, shieldTicks: FOES.shieldTicks,
    childHp: 1, bossDamage: 1, weaveSpeed: 1, overtime: BOSS.overtime,
  };
  for (let i = 0; i < level; i++) Object.assign(rules, ASCENSION[i]);
  return rules;
}

/** Revision 25: in Ascension every world is as tough as the end of the campaign, or a finished player would walk through the first nine.
 * Machines and last bosses have the health of `stage`. `hp`: share of it on Ascension 1. `step`: more for each further level.
 * `world`: some worlds have harder machines, so they get less. Measured with players who finished the campaign. */
export const SUMMIT = {
  stage: 50, hp: 1.27, step: 1.15,
  world: { 5: 1.1, 10: 0.85, 20: 1.05 } as Readonly<Partial<Record<number, number>>>,
} as const;

/** Share of the health of the last stage. A stage outside the tour is like the next one in it. */
export function summit(stage: number, level: number) {
  let share = SUMMIT.hp * (SUMMIT.world[Math.ceil(stage / 5) * 5] ?? 1);
  for (let n = 1; n < level; n++) share *= SUMMIT.step;
  return share;
}
