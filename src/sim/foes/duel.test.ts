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

function fight(revision28 = true, stage = 1, weapon: typeof config.loadout[number] = 'popgun', revision29 = false, revision30 = false) {
  const r = createBattle({ ...config, stage, revision28, revision29, revision30, weakPoints: true, loadout: [weapon] }, stub);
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

it('keeps the original valve on older replays and calibrates new starter weapons', () => {
  const first = (weapon: typeof config.loadout[number], latest: boolean) =>
    fight(true, 1, weapon, latest).state.boss!.attack!.marks[0]!.need;
  const base = JAW.valves[0]!;
  expect(first('lance-laser', false)).toBe(base);
  expect(first('buzz-blade', false)).toBe(base);
  expect(first('siege-rocket', true)).toBe(base);
  expect(first('lance-laser', true)).toBeLessThan(base);
  expect(first('buzz-blade', true)).toBeGreaterThan(base);
});

it('a killing shot during the dive cancels the hit before it reaches the city', () => {
  const r = fight(true, 1, 'siege-rocket', true), s = r.state;
  for (let i = 0; i < JAW.charge + JAW.dive - 1; i++) step(r);
  expect(s.boss!.duel!.dive).toBe(1);
  s.enemies.hp[0] = 1;
  damage(r, 0, 0, 10000, false);
  step(r);
  expect(s.boss).toBeNull();
  expect(s.hp).toBe(1000);
  expect(r.events.some(e => e.kind === 'boss-attack')).toBe(false);
});

it.each([[2,3],[3,1],[4,1],[5,2]] as const)('stage %i can break all targets or take a city hit', (stage, count) => {
  const make = () => fight(true,stage,'siege-rocket',true,true);
  const r = make(), b = r.state.boss!;
  expect(b.attack!.marks).toHaveLength(count);
  damage(r,0,0,1e7,false);
  for (let n=0;n<JAW.hold;n++) step(r);
  expect(r.blocked).toBe(1);
  expect(r.state.hp).toBe(1000);
  const miss = make();
  for (let n=0;n<JAW.charge+JAW.dive;n++) step(miss);
  expect(miss.state.hp).toBeLessThan(750);
  if (stage === 5) expect(miss.bossClock.jamUntil).toBeGreaterThan(miss.state.tick);
});

it('reveals the ice core on the next warning after half health', () => {
  const r = fight(true,5,'siege-rocket',true,true), b = r.state.boss!;
  r.state.enemies.hp[0] = r.state.enemies.maxHp[0]! * .4;
  step(r);
  expect(b.attack!.marks).toHaveLength(2);
  for (let n=0;n<JAW.charge+JAW.dive+JAW.rest;n++) step(r);
  expect(b.attack!.marks).toHaveLength(3);
});
