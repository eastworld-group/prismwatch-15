import { expect, it } from 'vitest';
import { BOSS, bossFocus } from '../../data/bosses';
import { JAW } from '../../data/duel';
import { TUNING } from '../../data/tuning';
import { damage } from '../combat/damage';
import { blastAll } from '../combat/power';
import { createBattle } from '../core/battle';
import { config, stub } from '../core/fixtures';
import { step } from '../core/step';
import { startBoss } from './boss';
import { tapBoss } from './taps';

function fight(revision28 = true, stage = 1) {
  const r = createBattle({ ...config, stage, revision28, weakPoints: true, loadout: ['popgun'] }, stub);
  r.empty = r.quiet = true;
  const s = r.state;
  s.wave = TUNING.waves;
  s.hp = s.maxHp = 1000;
  s.weapons[0]!.cooldown = 1e6;
  s.power.charge = 0;
  startBoss(r);
  s.tick = s.waveTick = BOSS.arrival - 1;
  step(r);
  return r;
}

it('keeps old runs and stage two on their original rules', () => {
  expect(fight(false).state.boss?.attack?.id).toBe('pile-driver');
  expect(fight(true, 2).state.boss?.duel).toBeUndefined();
});

it('aim and small power blasts cannot bypass the valve, and a miss lands once', () => {
  const r = fight(), s = r.state, b = s.boss!, m = b.attack!.marks[0]!;
  blastAll(r, m.x, m.y, 60, 1);
  expect(m.lit).toBeLessThan(m.need);
  for (let n = 0; n < JAW.charge; n++) step(r);
  expect(b.duel?.dive).toBe(JAW.dive);
  expect(s.hp).toBe(1000);
  for (let n = 0; n < JAW.dive + JAW.rest; n++) step(r);
  expect(s.hp).toBe(1000 - JAW.hit);
  expect(b.duel?.round).toBe(2);
});

it('takes a last-tick break, backfires once and pauses the storm for four seconds', () => {
  const r = fight(), b = r.state.boss!, hp = r.state.enemies.hp;
  b.attack!.tick = JAW.charge - 1;
  damage(r, 0, 0, JAW.valves[0]! * 2, false);
  const before = hp[0]!;
  step(r);
  expect(hp[0]).toBeLessThan(before);
  expect(b.stunned).toBe(240);
  const left = b.fury!.in;
  for (let n = 0; n < 240; n++) step(r);
  expect(b.fury!.in).toBe(left);
  expect(b.stunned).toBe(0);
  expect(r.blocked).toBe(1);
  expect(r.state.hp).toBe(1000);
});

it('allows a single late assist and slows only the last warning', () => {
  const r = fight(), b = r.state.boss!, a = b.attack!, m = a.marks[0]!;
  const tap = () => tapBoss(r, { kind: 'tap', tick: r.state.tick, seq: 1, x: m.x, y: m.y });
  tap();
  expect(m.lit).toBe(0);
  a.tick = JAW.charge - 1;
  tap(); tap();
  expect(m.lit).toBeCloseTo(m.need * JAW.tapShare);
  expect(bossFocus(r.state)).toBe(false);
  b.duel!.round = JAW.valves.length;
  expect(bossFocus(r.state)).toBe(true);
  step(r);
  expect(bossFocus(r.state)).toBe(false);
});

it('cancels a pending slam when the killing shot lands on the deadline', () => {
  const r = fight(), s = r.state;
  s.boss!.attack!.tick = JAW.charge - 1;
  s.enemies.hp[0] = 1;
  damage(r, 0, 0, 10000, false);
  step(r);
  expect(s.boss).toBeNull();
  expect(s.hp).toBe(1000);
  expect(r.events.some(e => e.kind === 'boss-attack')).toBe(false);
});
