import { describe, expect, it } from 'vitest';
import type { RunConfig, WeaponId } from '../contracts';
import { ITEM_TIERS, SLOTS } from '../contracts/ids';
import { SET_DEFS } from '../data';
import { createBuild, weaponStats } from './build';

const base = { stage: 45, seed: 1, robot: 'rook', loadout: ['seeker-missiles'], turrets: [], endless: false, gunTier: 0, ascension: 0 } as const;
const shots = (s: Readonly<Record<string, number>>) => s['count'] ?? s['beams'] ?? 1;
const hurt = (s: Readonly<Record<string, number>>) => (s['damage'] ?? s['dps'] ?? 0) * shots(s);

describe('the volley grows with the level of the weapon', () => {
  it.each(SET_DEFS.flatMap(set => set.builds.map((b, i) => [b.gun, set, i] as const)))('%s', (_, set, index) => {
    expect(SLOTS).toContain('gun');
    for (const tier of ITEM_TIERS) {
      const effects = [set.builds[index]!.steps[tier - 1]!.effect];
      const now = createBuild({ ...base, effects, revision26: true } as RunConfig), old = createBuild({ ...base, effects } as RunConfig);
      for (const weapon of old.weapons.keys() as Iterable<WeaponId>) {
        const at = [1, 2, 3, 4].map(r => weaponStats(now, weapon, r)), was = [1, 2, 3, 4].map(r => weaponStats(old, weapon, r));
        // The full storm at the last level, never a weaker volley before, and never fewer shots after a card. The Volt Bomb is one on purpose.
        expect(at[3]).toEqual(was[3]);
        for (let i = 0; i < 4; i++) expect(hurt(at[i]!)).toBeCloseTo(hurt(was[i]!), 6);
        for (let i = 1; i < (at[3]!['bomb'] ? 3 : 4); i++) expect(shots(at[i]!)).toBeGreaterThanOrEqual(shots(at[i - 1]!));
        // Many shots at the end: at most half of them at the start.
        if (shots(was[3]!) >= 6) expect(shots(at[0]!)).toBeLessThanOrEqual(shots(was[3]!) / 2);
      }
    }
  });
  it('shows a shot that a card adds at once', () => {
    const effects = [{ kind: 'weapon', weapon: 'seeker-missiles', add: { count: 13 } }] as const;
    const build = createBuild({ ...base, effects, revision26: true } as unknown as RunConfig), before = weaponStats(build, 'seeker-missiles', 1)['count']!;
    build.weapons.get('seeker-missiles')!.add['count']! += 2; build.cache.clear();
    expect(weaponStats(build, 'seeker-missiles', 1)['count']).toBe(before + 2);
  });
});
