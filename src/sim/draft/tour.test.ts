import { expect, it } from 'vitest';
import { createBattle } from '../core/battle';
import { config, stub } from '../core/fixtures';
import { scheduleEndless, scheduleWave } from '../core/spawning';
import { startBoss } from '../foes/boss';

it('scales the crowd and boss together only in new Endless battles', () => {
  function hp(endless: boolean, revision18?: boolean) {
    const run = createBattle({ ...config, stage: 30, endless, smoothEndless: true, endlessPressure: true, revision17: true, revision18 }, stub);
    if (endless) scheduleEndless(run);
    else scheduleWave(run);
    const first = run.plan[0]!;
    run.state.wave = 15;
    startBoss(run);
    return { crowd: first.hp / first.points, boss: run.state.enemies.maxHp[0]! };
  }
  const old = hp(true), current = hp(true, true);
  expect(old.crowd).toBeCloseTo(400000 * 0.29 * 10);
  expect(current.crowd).toBeCloseTo(95000 * 0.29 * 10);
  expect(current.boss / old.boss).toBeCloseTo(95000 / 400000, 8);
  expect(hp(true, false)).toEqual(old);
  expect(hp(false, true)).toEqual(hp(false));
});
