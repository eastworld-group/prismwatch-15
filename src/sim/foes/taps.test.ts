import { describe, expect, it } from 'vitest';
import { GESTURES, type Command, type CommandBody } from '../../contracts';
import { BOSS, BOSSES, movesOf, TAPS, TUNING } from '../../data';
import { trait } from '../../data/quirks';
import { markHit } from '../combat/quirks';
import { createSim } from '..';
import { createBattle, type Battle } from '../core/battle';
import { ATTACKS, config, shareFor, stub } from '../core/fixtures';
import { hash } from '../core/hash';
import { send, step } from '../core/step';
import { startBoss } from './boss';
import { pathPoint } from './taps';

let seq = 0;

/** The warning of one attack has just begun, and the gun looks away. `free` starts without one. */
function warn(id: string, free = false, gunTier: 0 | 7 = 0, tapOnly = false, bullseye = false, weakPoints = false) {
  const found = ATTACKS.find(a => a.id === id)!, { stage, endless, wave, index } = found;
  const run = createBattle({ ...config, ...(bullseye && { effects: [trait('mark')] }), ...(tapOnly && { tapOnly }), ...(weakPoints && { weakPoints }), stage, endless, gunTier, loadout: ['popgun'] }, stub), s = run.state;
  run.empty = run.quiet = true;
  s.wave = wave;
  s.hp = s.maxHp = 1e6;
  s.weapons[0]!.cooldown = 1e6;
  s.aim.x = 0;
  s.aim.y = TUNING.gun.y - 60;
  startBoss(run);
  s.tick = s.waveTick = BOSS.arrival - 1;
  run.bossClock.next = index;
  if (free) run.bossClock.rest = 1e6;
  s.enemies.hp[0]! *= shareFor(found);
  step(run);
  return run;
}
const say = (run: Battle, x: number, y: number, drag?: true) => send(run, { tick: run.state.tick, seq: seq++, kind: 'tap', x: Math.round(x), y: Math.round(y), ...(drag && { drag }) });
const wait = (run: Battle, n: number = TAPS.every) => { for (let i = 0; i < n; i++) step(run); };
const tap = (run: Battle, at: { x: number; y: number }, drag?: true) => { say(run, at.x, at.y, drag); wait(run); };
const of = <K extends string>(run: Battle, kind: K) => run.events.filter(e => e.kind === kind) as Extract<Battle['events'][number], { kind: K }>[];

describe('three-tap interrupts', () => {
  it('repairs once even if a weapon and the player both hit the button', () => {
    for (const auto of [false, true]) {
      const run = warn('cannon', false, 0, true, true), s = run.state;
      s.hp = 50;
      if (auto) markHit(run);
      const point = s.boss!.attack!.tap!;
      for (let i = 0; i < 3; i++) tap(run, point);
      expect(s.hp).toBe(52);
    }
  });

  it('closes the button as soon as Auto stops a leap and denies late counter credit', () => {
    const run = warn('stamp', false, 7, true), attack = run.state.boss!.attack!;
    run.bossClock.land = 25;
    attack.tick = attack.warnTicks - BOSS.leap.fall - 1;
    for (const m of attack.marks) m.lit = m.need;
    step(run);
    expect(attack.tap!.open).toBe(false);
    for (let i = 0; i < 3; i++) tap(run, attack.tap!);
    wait(run, BOSS.leap.air);
    expect(of(run, 'boss-attack')[0]?.counter).toBeFalsy();
    expect(attack.tap!.lit).toBe(0);
  });

  it.each(ATTACKS.map(a => a.id))('cancels %s from one stationary ring', id => {
    const run = warn(id, false, 0, true), boss = run.state.boss!, at = boss.attack!.tap!;
    const point = { x: at.x, y: at.y };
    tap(run, point, true);
    tap(run, { x: 0, y: 0 });
    expect(at.lit).toBe(0);
    tap(run, point);
    tap(run, point);
    expect(at.lit).toBe(2);
    expect(run.blocked).toBe(0);
    tap(run, point);
    expect(run.blocked).toBe(1);
    expect(boss.stunned).toBeGreaterThan(0);
    expect(boss.spots).toHaveLength(0);
    expect(of(run, 'boss-tap').map(e => e.amount)).toEqual([0, 0, 0]);
    expect(of(run, 'boss-attack')[0]).toMatchObject({ stopped: true, counter: true });
  });
});

describe('a finger on a mark', () => {
  it('stops the cannon with one tap and leaves Auto in charge', () => {
    const run = warn('cannon'), { boss, aim } = run.state;
    aim.auto = true;
    tap(run, boss!.attack!.marks[0]!);
    expect(aim).toMatchObject({ auto: true, handUntil: 0 });
    expect(run.blocked).toBe(1);
    expect(boss!.stunned).toBeGreaterThan(0);
    expect(boss!.combo).toMatchObject({ count: 1, best: 1 });
    expect(of(run, 'boss-attack')[0]!.counter).toBeUndefined();
  });

  it('readies another SSS pattern for a counter, without cancelling the current follow-up', () => {
    const run = warn('pile-driver', false, 7), clocks = run.combat.progress.clocks;
    clocks.patternAt = 900;
    clocks.echoAt = 600;
    clocks.echoWave = run.state.wave;
    for (let i = 0; i < 16 && !run.blocked; i++) tap(run, run.state.boss!.attack!.marks[0]!, true);
    expect(of(run, 'boss-attack')[0]!.counter).toBe(true);
    expect(clocks.patternAt).toBeLessThanOrEqual(run.state.tick);
    expect(clocks.echoAt).toBe(600);
  });

  it.each(['clamp', 'pile-driver'])('repeated taps cannot replace the gesture on %s', id => {
    const run = warn(id), mark = run.state.boss!.attack!.marks[0]!;
    tap(run, mark);
    const first = mark.lit;
    for (let i = 0; i < 12; i++) tap(run, mark);
    expect(mark.lit).toBe(first);
    expect(run.blocked).toBe(0);
    const hp = run.state.enemies.hp[0]!;
    for (let i = 0; i < 18 && !run.blocked; i++) {
      tap(run, mark.path ? pathPoint(mark.path, Math.min(1, mark.lit / mark.need + .15)) : mark, true);
    }
    expect(of(run, 'boss-attack')).toMatchObject([{ stopped: true, counter: true }]);
    expect(run.state.enemies.hp[0]).toBeLessThan(hp);
  });

  it('counts one of two taps in the same tick, the first one sent, and none that misses', () => {
    const trial = () => {
      seq = 0;
      const run = warn('swarm'), { marks } = run.state.boss!.attack!;
      say(run, marks[1]!.x, marks[1]!.y);
      say(run, marks[0]!.x, marks[0]!.y);
      step(run);
      expect(marks.map(m => m.lit > 0)).toEqual([false, true, false]);
      const before = marks[1]!.lit;
      say(run, marks[1]!.x, marks[1]!.y); // Too soon.
      step(run);
      expect(marks[1]!.lit).toBe(before);
      wait(run);
      tap(run, { x: marks[1]!.x, y: marks[1]!.y + marks[1]!.radius * TAPS.reach + 8 });
      expect(of(run, 'boss-tap')).toHaveLength(1);
      return hash(run);
    };
    expect(trial()).toBe(trial());
  });

  it('does nothing on a closed mark, on a copy, or without a boss', () => {
    const spools = warn('warp-line');
    tap(spools, spools.state.boss!.attack!.marks[2]!);
    const panes = warn('shutter'), { marks, real } = panes.state.boss!.attack!;
    tap(panes, marks[(real + 1) % 3]!);
    expect([...of(spools, 'boss-tap'), ...of(panes, 'boss-tap')]).toEqual([]);
    tap(panes, marks[real]!);
    expect(of(panes, 'boss-tap')).toHaveLength(1);
    const calm = createBattle(config, stub);
    tap(calm, { x: 270, y: 300 });
    expect(calm.state.phase).toBe('combat');
  });

  it('takes numbers in order: a wrong one neither counts nor ends the row, the next one finishes the last', () => {
    const run = warn('operation'), { marks } = run.state.boss!.attack!, { combo } = run.state.boss!;
    expect(marks.map(m => m.gesture)).toEqual(['order', 'order', 'order']);
    // One hand, the other hand, then the head.
    expect(marks[2]!.y).toBeLessThan(marks[0]!.y);
    tap(run, marks[0]!);
    expect(marks[0]!.lit).toBe(marks[0]!.need);
    expect(marks[0]!.lit).toBeGreaterThan(marks[0]!.need / 2);
    tap(run, marks[2]!);
    expect(marks[2]!.lit).toBe(0);
    expect(combo.count).toBe(1);
    tap(run, marks[1]!, true);
    expect(marks[1]!.lit).toBe(marks[1]!.need);
    tap(run, marks[2]!, true);
    expect(of(run, 'boss-attack')[0]!.counter).toBe(true);
    expect(run.blocked).toBe(1);
  });

  it('follows a line only near the point it has reached, and not for a finger that stands still', () => {
    const run = warn('cold-door'), mark = run.state.boss!.attack!.marks[0]!;
    const at = (share: number) => pathPoint(mark.path!, share), share = () => mark.lit / mark.need;
    expect(mark.path![0]).toEqual({ x: mark.x, y: mark.y });
    tap(run, at(0.5), true);
    expect(mark.lit).toBe(0);
    tap(run, at(0));
    const start = share();
    expect(start).toBeGreaterThan(0);
    expect(start).toBeLessThan(0.2);
    tap(run, at(share()), true);
    tap(run, at(share()), true);
    expect(share() - start).toBeLessThan(0.05);
    for (let n = 0; n < 30 && !run.blocked; n++) tap(run, at(Math.min(1, share() + 0.15)), true);
    expect(run.blocked).toBe(1);
    // A drag adds to the row far less often than it moves the line.
    expect(run.state.boss!.combo.count).toBeLessThan(6);
  });

  it('fills a hold with a resting finger, and leaves a tap mark alone under one', () => {
    const run = warn('verdict'), mark = run.state.boss!.attack!.marks[0]!;
    let ticks = 0;
    for (; !run.blocked && ticks < 90; ticks += TAPS.every) tap(run, mark, true);
    expect(run.blocked).toBe(1);
    expect(ticks).toBeGreaterThan(24);
    const other = warn('cannon');
    tap(other, other.state.boss!.attack!.marks[0]!, true);
    expect(other.state.boss!.attack!.marks[0]!.lit).toBe(0);
  });

  it('works on a small boss too, which has no weak spots and no last phase', () => {
    const run = createBattle({ ...config, loadout: ['popgun'] }, stub), s = run.state;
    run.empty = run.quiet = true;
    s.wave = 8;
    s.weapons[0]!.cooldown = 1e6;
    s.aim.x = 0;
    wait(run, BOSS.arrival);
    const boss = s.boss!, mark = boss.attack!.marks[0]!;
    expect(boss.mini).toBe(true);
    s.enemies.hp[0]! *= 0.1;
    for (let n = 0; n < 12 && !boss.stunned; n++) tap(run, mark, true);
    expect(boss.stunned).toBeGreaterThan(0);
    wait(run, 40);
    expect(boss).toMatchObject({ last: false, spots: [] });
  });
});

describe('the row', () => {
  it('ends after a while without a touch, but only while there is something to touch', () => {
    const run = warn('pile-driver'), { combo } = run.state.boss!, mark = run.state.boss!.attack!.marks[0]!;
    tap(run, mark);
    wait(run, TAPS.row - TAPS.every - 1);
    expect(combo.count).toBe(1);
    step(run);
    expect(combo).toEqual({ count: 0, left: 0, best: 1 });
    const calm = warn('pile-driver', true), row = calm.state.boss!.combo;
    row.count = row.left = 5;
    wait(calm, 50);
    expect(row).toMatchObject({ count: 5, left: 5 });
  });

  it('hits harder the longer it is, up to a limit, and as hard as the player has become', () => {
    const amount = (count: number, strength = 1) => {
      const run = warn('cannon');
      run.build.stats.damage = strength;
      run.state.boss!.combo.count = count;
      tap(run, run.state.boss!.attack!.marks[0]!);
      return of(run, 'boss-tap')[0]!.amount;
    };
    expect(amount(10)).toBeCloseTo(amount(0) * (1 + 10 * TAPS.grow));
    expect(amount(TAPS.most + 60)).toBeCloseTo(amount(TAPS.most));
    expect(amount(0, 50)).toBeCloseTo(50 * amount(0));
  });

  it('pays stun, a full Power Shot and a big hit, and pays again much later', () => {
    const touch = (count: number, stunned = 0) => {
      const run = warn('cannon'), boss = run.state.boss!;
      run.state.power.charge = 0;
      boss.combo.count = count - 1;
      if (stunned) {
        boss.attack = null;
        boss.stunned = run.bossClock.rest = stunned;
        step(run);
        tap(run, boss.spots[0]!);
      } else tap(run, boss.attack!.marks[0]!);
      return run;
    };
    const steps = Array.from({ length: 80 }, (_, i) => of(touch(i + 1), 'boss-combo').map(e => [e.combo, e.step])).flat();
    expect(steps).toEqual([[6, 0], [14, 1], [25, 2], [56, 0], [64, 1], [75, 2]]);
    const stun = touch(6, 60), plain = touch(5, 60);
    expect(stun.state.boss!.stunned - plain.state.boss!.stunned).toBe(TAPS.stun);
    expect(stun.bossClock.rest).toBeGreaterThanOrEqual(stun.state.boss!.stunned);
    // The sixth input completes this stop and extends it.
    const saved = touch(6);
    expect(saved.blocked).toBe(1);
    expect(saved.state.boss!.stunned).toBeGreaterThan(BOSS.stun);
    expect(touch(14).state.power.charge).toBe(1);
    const lost = (run: Battle) => run.state.enemies.maxHp[0]! - run.state.enemies.hp[0]!;
    expect(lost(touch(25))).toBeGreaterThan(5 * lost(touch(24)));
  });

  it('wins the run when a tap is the last hit, and pays nothing after that', () => {
    const run = warn('cannon'), s = run.state;
    s.boss!.combo.count = 24;
    s.enemies.hp[0] = 1e-6;
    tap(run, s.boss!.attack!.marks[0]!);
    expect(s).toMatchObject({ phase: 'won', boss: null });
    expect(of(run, 'boss-death')).toHaveLength(1);
    expect(of(run, 'boss-combo')).toEqual([]);
  });

  it('is shrugged off by a boss that knows the main gun, and teaches it nothing', () => {
    const run = warn('sceptre'), boss = run.state.boss!, first = boss.attack!.marks[0]!;
    tap(run, first);
    expect(run.bossClock.traits!.lesson).toEqual({});
    const adapted = warn('sceptre');
    adapted.state.boss!.trait.learned = 'popgun';
    tap(adapted, adapted.state.boss!.attack!.marks[0]!);
    const [open] = of(run, 'boss-tap'), [known] = of(adapted, 'boss-tap');
    expect(known!.amount).toBeLessThan(0.7 * open!.amount);
  });
});

describe('weak spots', () => {
  const stunned = () => {
    const run = warn('cannon', true), boss = run.state.boss!;
    boss.stunned = run.bossClock.rest = BOSS.stun;
    step(run);
    return { run, boss };
  };

  it('show one bolt for the whole stun and go at no cost', () => {
    const { run, boss } = stunned(), hp = run.state.enemies.hp[0]!, ids = new Set<number>();
    const { x, y } = run.state.enemies, r = BOSSES[0]!.radius;
    let most = 0;
    while (boss.stunned) {
      most = Math.max(most, boss.spots.length);
      for (const spot of boss.spots) {
        ids.add(spot.id);
        const dx = spot.x - x[0]!, dy = spot.y - y[0]!;
        expect(dx * dx + dy * dy).toBeLessThan(r * r);
        expect(spot.left).toBeGreaterThan(0);
        expect(spot.left).toBeLessThanOrEqual(spot.total);
      }
      step(run);
    }
    expect(most).toBe(TAPS.spots.atOnce);
    expect(ids.size).toBeLessThanOrEqual(TAPS.spots.perStun);
    expect(boss.spots).toEqual([]);
    expect(run.state.enemies.hp[0]).toBe(hp);
  });

  it('break once for a strong hit without spawning a tap chain', () => {
    const { run, boss } = stunned();
    const first = boss.spots[0]!;
    tap(run, first, true);
    expect(boss.spots).toContain(first);
    tap(run, first);
    expect(boss.spots).not.toContain(first);
    const [event] = of(run, 'boss-tap'), other = warn('cannon');
    expect(event).toMatchObject({ on: 'spot', x: first.x, y: first.y, combo: 1 });
    tap(other, other.state.boss!.attack!.marks[0]!);
    expect(event!.amount).toBeGreaterThan(of(other, 'boss-tap')[0]!.amount * 2);
    wait(run, TAPS.spots.next);
    expect(boss.spots.length).toBe(0);
  });

  it('never let ten fingers break more than one stun has', () => {
    const { run, boss } = stunned();
    while (boss.stunned) {
      for (const spot of [...boss.spots]) say(run, spot.x, spot.y);
      step(run);
    }
    expect(of(run, 'boss-tap').length).toBeLessThanOrEqual(TAPS.spots.perStun);
  });
});

it('comes back exactly the same from a saved run, taps and all', () => {
  const setup = { ...config, seed: 12, loadout: ['popgun'] as const };
  const start = () => {
    const sim = createSim(setup), state = sim.state as { -readonly [K in keyof typeof sim.state]: (typeof sim.state)[K] };
    state.wave = TUNING.waves;
    return sim;
  };
  const sim = start(), log: Command[] = [];
  const give = (body: CommandBody) => { const c = { ...body, tick: sim.state.tick, seq: log.length }; log.push(c); sim.send(c); };
  give({ kind: 'auto-aim', enabled: true });
  while (sim.state.tick < 1500 && sim.state.phase === 'combat') {
    const boss = sim.state.boss, at = boss?.spots[0] ?? boss?.attack?.marks.find(m => m.lit < m.need);
    if (at && sim.state.tick % 4 === 0) give({ kind: 'tap', x: Math.round(at.x), y: Math.round(at.y), ...(sim.state.tick % 8 && { drag: true as const }) });
    sim.step();
  }
  expect(sim.state.boss!.combo.best).toBeGreaterThan(5);
  const saved = { tick: sim.state.tick, hash: sim.hash(), commands: JSON.parse(JSON.stringify(log)) as Command[] }, again = start();
  for (const c of saved.commands) again.send(c);
  while (again.state.tick < saved.tick) again.step();
  expect(again.hash()).toBe(saved.hash);
  // And the hash sees them: one tap less is another run.
  const less = start();
  for (const c of saved.commands.slice(0, -40)) less.send(c);
  while (less.state.tick < saved.tick) less.step();
  expect(less.hash()).not.toBe(saved.hash);
});

describe('gestures', () => {
  const kinds = (i: number) => new Set(movesOf(BOSSES[i]!).flatMap(a => a.marks.map(m => m.gesture ?? 'tap')));
  it('start with a hold, a tap and a trace, then later add ordered moves', () => {
    const first = GESTURES.map(g => BOSSES.findIndex((_, i) => kinds(i).has(g)) + 1);
    expect([...kinds(0)]).toEqual(['hold', 'tap', 'slide']);
    expect(first).toEqual([1, 1, 1, 6]);
    for (let i = 3; i < BOSSES.length; i++) expect(kinds(i).size, BOSSES[i]!.name).toBeGreaterThanOrEqual(2);
  });

  it('give a slide a line, and numbers only to whole attacks that need every mark at any time', () => {
    for (const { attack: { marks, rule, id } } of ATTACKS) {
      for (const m of marks) expect(!!m.path?.length, id).toBe(m.gesture === 'slide');
      if (!marks.some(m => m.gesture === 'order')) continue;
      expect(marks.length, id).toBeGreaterThan(1);
      expect(marks.every(m => m.gesture === 'order' && !m.open), id).toBe(true);
      expect(['true-one', 'part'], id).not.toContain(rule);
    }
  });

  it('draw no two slides alike', () => {
    const lines = ATTACKS.flatMap(({ attack: a }) => a.marks[0]!.path ? [JSON.stringify(a.marks[0]!.path)] : []);
    expect(new Set(lines).size).toBe(lines.length);
  });
});

describe('aimed weak points', () => {
  it.each(ATTACKS.map(a => a.id))('tracks the open parts of %s at 4× with no gesture or tap damage', id => {
    const run = warn(id, false, 0, false, false, true), s = run.state, boss = s.boss!;
    const attack = boss.attack!, hp = s.enemies.hp[0];
    s.aim.speed = 4;
    expect(attack.tap).toBeUndefined();
    expect(attack.marks.every(m => m.gesture === 'tap' && !m.path)).toBe(true);
    for (let k = 0; boss.attack && k <= attack.warnTicks; k++) {
      const part = attack.marks.find((m, i) => m.open && m.lit < m.need && (attack.rule !== 'true-one' || attack.real === i));
      if (part && attack.focus === -1) say(run, part.x, part.y);
      step(run);
    }
    expect(boss.stunned).toBeGreaterThan(0);
    expect(of(run, 'boss-attack')[0]?.counter).toBe(true);
    expect(of(run, 'boss-tap')).toHaveLength(0);
    // Overtime can mend itself, but directing aim must never take HP.
    expect(s.enemies.hp[0]).toBeGreaterThanOrEqual(hp!);
    expect(of(run, 'hit')).toHaveLength(0);
    expect(boss.spots).toHaveLength(0);
  });

  it('waits for Rusty to aim and lets a miss through', () => {
    const run = warn('pile-driver', false, 0, false, false, true);
    const attack = run.state.boss!.attack!, part = attack.marks[0]!;
    for (let n = 0; n < 5; n++) say(run, part.x, part.y);
    step(run);
    expect(part.lit).toBe(0);
    step(run);
    expect(part.lit).toBe(1);
    send(run, { kind: 'aim', x: 5, y: 810, tick: run.state.tick, seq: seq++ });
    wait(run, attack.warnTicks);
    expect(of(run, 'boss-attack')[0]?.stopped).toBe(false);
  });
});
