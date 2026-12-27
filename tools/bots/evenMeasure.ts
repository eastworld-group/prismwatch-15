import type { CardEffect, GunId, ItemTier, RunConfig, RunResult, Save, SetId, StageId } from '../../src/contracts';
import { EVEN, gunParts, itemKey, PACK_POWER, SET_DEFS, TUNING } from '../../src/data';
import { runConfig } from '../../src/meta';
import { isSpecial } from '../../src/meta/guns';
import { tierOf } from '../../src/meta/items';
import { createSim } from '../../src/sim';
import { simulate, type Bot } from './play';

export interface Shot { save: Save; stage: StageId; seed?: number }
export interface Reading { was: number; at: [factor: number, score: number][]; winRate: number; strong: number | null }
export const mean = (list: readonly number[]) => list.reduce((sum, n) => sum + n, 0) / list.length;
/** As in the original career measurement, boost the entire plain loadout to set the special target. */
export const SPECIAL = 1.35;

export function score({ won, wavesCleared, bossLeft }: Pick<RunResult, 'won' | 'wavesCleared' | 'bossLeft'>) {
  return won ? 1 : 0.5 * (wavesCleared / (TUNING.waves - 1) + 1 - (bossLeft ?? 1));
}

export function withGun(save: Save, gun: GunId, tier: ItemTier): Save {
  const key = itemKey(gun, tier);
  return { ...save, bag: { ...save.bag, [key]: 1 }, worn: { ...save.worn, gun: key }, form: Math.max(save.form, tier) as Save['form'] };
}

// runConfig adds the six-piece effect by reference. The two- and four-piece bonuses
// depend only on armour. Odd Socks (six different sets) also depends on the gun.
const full = new Set(SET_DEFS.flatMap(set => set.bonuses.filter(b => b.pieces === 6).map(b => b.effect)));
export function independentOfSet(effect: CardEffect) {
  return !full.has(effect) && !(effect.kind === 'behaviour' && effect.hook === 'quirk' && effect.params.odd);
}

export function gunRow(table: typeof EVEN, gun: GunId) {
  const [set, build] = gunParts(gun);
  return table[set][build];
}

interface Trial {
  what: GunId | SetId; tier: ItemTier; shots: readonly Shot[]; factors: readonly number[];
  bot: Bot; reference: boolean; neutral: boolean; strength?: number;
}

/** One synchronous trial in an isolated worker (or the old single-item CLI).
 * Change the value read by runConfig so both halves of a special get the change. */
export function measure({ what, tier, shots, factors, bot, reference, neutral, strength }: Trial): Reading {
  const gun = what.includes('-') ? what as GunId : null, pack = what as SetId;
  const row = gun && gunRow(EVEN, gun), original = row ? row[tier - 1]! : PACK_POWER[pack], was = strength ?? original;
  const setPower = (n: number) => {
    if (row) (row as unknown as number[])[tier - 1] = n;
    else (PACK_POWER as Record<SetId, number>)[pack] = n;
  };
  const dressed = shots.map((shot, i) => {
    const { save, stage, seed = 700 + i } = shot;
    if (gun) return { save: withGun(save, gun, tier), stage, seed };
    const key = itemKey(`${pack}-pack`, tierOf(save.worn.pack) || tier);
    return { save: { ...save, bag: { ...save.bag, [key]: 1 }, worn: { ...save.worn, pack: key } }, stage, seed };
  });
  let wins = 0;
  function far(factor: number, boost = false) {
    setPower(was * factor);
    return mean(dressed.map(({ save, stage, seed }) => {
      const config = runConfig(save, { seed, stage, endless: false });
      let effects: RunConfig['effects'] = neutral ? config.effects.filter(independentOfSet) : config.effects;
      if (boost) effects = [...effects, ...config.loadout.map(weapon => ({ kind: 'weapon', weapon, mul: { power: SPECIAL } }) as const)];
      const result = simulate(createSim, bot, { ...config, effects }, bot === 'human' ? 2 : 4);
      if (factor === 1 && !boost && result.won) wins++;
      return score(result);
    }));
  }
  try {
    const at: Reading['at'] = factors.map(k => [k, far(k)]);
    return { was, at, winRate: wins / shots.length, strong: reference && gun && !isSpecial(gun) ? far(1, true) : null };
  } finally {
    setPower(original);
  }
}
