import { JAW } from '../../data/duel';
import { Rng } from '../rng';
import { markHit } from '../combat/quirks';
import { FIELD_W, type BossState, type Command } from '../../contracts';
import { TAPS } from '../../data';
import type { Battle } from '../core/battle';
import { damage } from '../combat/damage';
import { worth } from '../combat/power';
import { hitScale, markTargetX } from './boss';

type Point = { x: number; y: number };
type Mark = NonNullable<BossState['attack']>['marks'][number];

/** Part of bossClock, so the replay hash includes it. */
export interface TapClock {
  /** First tick on which a finger counts again, and on which a finger that stays down adds to the row again. */
  next: number;
  /** A real gesture contributed to this warning. Reset at the start of each attack. */
  counter?: number;
  drag: number;
  /** Stun won during an attack. It waits for the next one that is stopped. */
  stun: number;
  /** Ticks until the next weak spot, and how many this stun has shown. */
  spotIn: number;
  shown: number;
}
export const tapClock = (): TapClock => ({ next: 0, drag: 0, stun: 0, spotIn: 0, shown: 0 });

const between = (a: Point, b: Point) => Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));
const lengthOf = (path: readonly Point[]) => {
  let length = 0;
  for (let i = 1; i < path.length; i++) length += between(path[i - 1]!, path[i]!);
  return length;
};

/** The point a line has reached: `share` of its whole length, 0 to 1. */
export function pathPoint(path: readonly Point[], share: number): Point {
  let left = share * lengthOf(path);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!, b = path[i]!, length = between(a, b);
    if (left <= length && length) return { x: a.x + (b.x - a.x) * left / length, y: a.y + (b.y - a.y) * left / length };
    left -= length;
  }
  return { ...path[path.length - 1]! };
}

/** How far a finger at `p` brings the line: the nearest point of it that is not behind and not too far ahead. */
function follow(path: readonly Point[], share: number, p: Point) {
  const total = lengthOf(path), from = share * total, to = Math.min(total, from + TAPS.stride);
  let best = from, near = Infinity, start = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!, b = path[i]!, length = between(a, b), end = start + length;
    if (length && end >= from && start <= to) {
      const along = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / length;
      const at = Math.max(from, start, Math.min(to, end, start + along)), part = (at - start) / length;
      const distance = between(p, { x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part });
      if (distance < near) { near = distance; best = at; }
    }
    start = end;
  }
  return total - best <= TAPS.end ? 1 : best / total;
}

const reachOf = (radius: number) => Math.max(radius * TAPS.reach, TAPS.least);
/** Adds light to the mark under the finger. Null when it did nothing. */
function touchMark(run: Battle, p: Point, drag: boolean) {
  const marks = run.state.boss!.attack?.marks;
  if (!marks) return null;
  const next = marks.findIndex(m => m.gesture === 'order' && m.lit < m.need);
  let mark: Mark | null = null, at: Point = p, near = Infinity;
  for (let j = 0; j < marks.length; j++) {
    const m = marks[j]!, line = m.gesture === 'slide' && m.path;
    if (markTargetX(run, j) === null || (m.gesture === 'order' && j !== next) || (drag && !line && m.gesture !== 'hold' && m.gesture !== 'order')) continue;
    const point = line ? pathPoint(line, m.lit / m.need) : m, distance = between(p, point);
    if (distance > (line ? Math.max(TAPS.stride, reachOf(m.radius)) : reachOf(m.radius)) || distance >= near) continue;
    mark = m; near = distance; at = { x: point.x, y: point.y };
  }
  if (!mark) return null;
  const { light, fewest } = TAPS, add = (kind: keyof typeof light) => Math.max(fewest[kind], Math.ceil(mark!.need * light[kind]));
  let lit = mark.lit;
  if (mark.gesture === 'tap') lit += add('tap');
  else if (mark.gesture === 'order') lit += add('order');
  else if (!drag) {
    // Lifting and tapping repeatedly cannot wind a crank or charge a hold.
    if (lit > 0) return null;
    lit = add('start');
  } else if (mark.gesture === 'hold') lit += add('hold');
  else {
    const share = lit / mark.need, reached = follow(mark.path!, share, p);
    // Standing still on a line does nothing.
    if (reached - share < 1e-6) return null;
    lit = reached * mark.need;
  }
  if (drag || mark.gesture === 'order') {
    const taps = run.bossClock.taps;
    taps.counter = (taps.counter ?? 0) + (Math.min(lit, mark.need) - mark.lit) / mark.need / marks.length;
  }
  mark.lit = Math.min(mark.need, lit);
  if (mark.lit === mark.need) markHit(run);
  return { at, slow: mark.gesture === 'slide' || mark.gesture === 'hold' };
}

function breakSpot(run: Battle, p: Point) {
  const { spots } = run.state.boss!, { taps } = run.bossClock;
  let hit = -1, near = Infinity;
  spots.forEach((spot, j) => {
    const distance = between(p, spot);
    if (distance <= reachOf(spot.radius) && distance < near) { hit = j; near = distance; }
  });
  if (hit < 0) return null;
  const { x, y } = spots.splice(hit, 1)[0]!;
  taps.spotIn = Math.min(taps.spotIn, TAPS.spots.next);
  return { x, y };
}

/** Counts with the Power Shots. A boss cannot learn a finger, but one that knows the main gun shrugs off both alike. */
export function hurtBoss(run: Battle, i: number, seconds: number) {
  const { weapons, enemies: { hp, shield } } = run.state, before = hp[i]! + shield[i]!;
  const known = hitScale(run, i, weapons[0]!.weapon) / hitScale(run, i);
  run.piercing = true;
  damage(run, 0, i, worth(run, seconds) * known, true);
  run.piercing = false;
  return before - hp[i]! - shield[i]!;
}

function prize(run: Battle, i: number, count: number) {
  const { state: s, bossClock: clock } = run, { prizes, again } = TAPS, boss = s.boss!;
  const step = prizes.findIndex(at => (count - 1) % again + 1 === at);
  if (step < 0) return;
  run.emit({ tick: s.tick, kind: 'boss-combo', step: step as 0 | 1 | 2, combo: count });
  if (step === 2) hurtBoss(run, i, TAPS.bigHit);
  else if (step === 1) {
    if (s.power.charge < 1) run.emit({ tick: s.tick, kind: 'power-ready' });
    s.power.charge = 1;
  } else if (boss.stunned) {
    boss.stunned += TAPS.stun;
    clock.rest = Math.max(clock.rest, boss.stunned);
  } else clock.taps.stun = TAPS.stun;
}

/** A finger on the last or a small boss. The gun goes on by itself. */
export function tapBoss(run: Battle, c: Extract<Command, { kind: 'tap' }>) {
  const { state: s, bossClock: { taps } } = run, { boss, tick, enemies: e } = s;
  if (!boss || tick < taps.next) return;
  const i = e.id.indexOf(boss.id), p = { x: Math.round(c.x), y: Math.round(c.y) };
  if (e.hp[i]! <= 0) return;
  if (boss.duel) {
    const a = boss.attack, valve = a?.marks.find(m => between(p, m) <= reachOf(m.radius) && (!s.config.revision30 || m.lit < m.need));
    if (a && valve && !c.drag && !boss.duel.tapped && a.tick >= a.warnTicks * JAW.tapFrom && between(p, valve) <= reachOf(valve.radius)) {
      boss.duel.tapped = true;
      a.focus = a.marks.indexOf(valve);
      valve.lit = Math.min(valve.need, valve.lit + valve.need * JAW.tapShare);
    }
    return;
  }
  if (s.config.weakPoints) {
    // Select a moving part once. Repeated taps cannot add light or deal damage.
    const attack = boss.attack;
    if (!attack || c.drag) return;
    let hit = -1, nearest = Infinity;
    for (let j = 0; j < attack.marks.length; j++) {
      const m = attack.marks[j]!, distance = between(p, m);
      if (!m.open || m.lit >= m.need || distance > reachOf(m.radius) || distance >= nearest) continue;
      hit = j;
      nearest = distance;
    }
    if (hit >= 0 && markTargetX(run, hit) !== null) attack.focus = hit;
    return;
  }
  if (s.config.tapOnly) {
    const tap = boss.attack?.tap;
    if (!tap?.open || c.drag || between(p, tap) > tap.radius + 8) return;
    taps.next = tick + TAPS.every;
    tap.open = ++tap.lit < tap.need;
    if (!tap.open) markHit(run);
    run.emit({ tick, kind: 'boss-tap', on: 'mark', x: tap.x, y: tap.y, combo: tap.lit, amount: 0 });
    return;
  }
  const spot = c.drag ? null : breakSpot(run, p), mark = spot ? null : touchMark(run, p, !!c.drag), at = spot ?? mark?.at;
  if (!at) return;
  const { combo } = boss;
  taps.next = tick + TAPS.every;
  combo.left = TAPS.row;
  // Resting on a mark must not count more often than a tap on it would.
  if (mark?.slow) {
    if (tick < taps.drag) return;
    taps.drag = tick + TAPS.dragEvery;
  }
  combo.best = Math.max(combo.best, ++combo.count);
  const amount = hurtBoss(run, i, TAPS.seconds[spot ? 'spot' : 'mark'] * (1 + TAPS.grow * Math.min(combo.count - 1, TAPS.most)));
  run.emit({ tick, kind: 'boss-tap', on: spot ? 'spot' : 'mark', x: at.x, y: at.y, combo: combo.count, amount });
  if (e.hp[i]! > 0) prize(run, i, combo.count);
}

/** Once a tick, after the stun has counted down. */
export function tickTaps(run: Battle, i: number, body: number) {
  if (run.state.config.tapOnly || run.state.config.weakPoints) return;
  const { state: { enemies: e }, bossClock: { taps } } = run, boss = run.state.boss!, { combo, spots: list } = boss;
  const { spots } = TAPS;
  if (combo.left && (list.length || boss.attack?.marks.some((_, j) => markTargetX(run, j) !== null)) && !--combo.left) combo.count = 0;
  if (!boss.stunned || boss.mini) {
    list.length = taps.spotIn = taps.shown = 0;
    return;
  }
  const dx = e.x[i]! - e.prevX[i]!, dy = e.y[i]! - e.prevY[i]!;
  for (let j = list.length - 1; j >= 0; j--) {
    const spot = list[j]!;
    spot.x += dx;
    spot.y += dy;
    if (!--spot.left) list.splice(j, 1);
  }
  if (taps.shown >= spots.perStun || list.length >= spots.atOnce || --taps.spotIn > 0) return;
  // Weak-spot layout must never change later attack rolls or reinforcement patterns.
  const rng = new Rng(run.state.config.seed ^ run.state.tick ^ boss.id);
  const { radius } = spots, reach = Math.round(body * spots.spread);
  let at: Point = { x: 0, y: 0 };
  // A few tries for a place of its own.
  for (let n = 0; n < 4; n++) {
    at = {
      x: Math.max(radius, Math.min(FIELD_W - radius, e.x[i]! + rng.int(2 * reach + 1) - reach)),
      y: Math.max(radius, e.y[i]! + rng.int(2 * reach + 1) - reach),
    };
    if (list.every(spot => between(spot, at) >= 2 * radius)) break;
  }
  const left = Math.min(spots.life, boss.stunned);
  list.push({ id: run.nextId++, ...at, radius, left, total: left });
  taps.spotIn = spots.every;
  taps.shown++;
}
