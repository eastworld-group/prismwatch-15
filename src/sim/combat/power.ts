import { markHit, powerQuirk } from './quirks';
import { FIELD_W, type PowerFlight, type PowerKind, type RobotId } from '../../contracts';
import { COMBAT, POWER, SET_DEFS, TUNING } from '../../data';
import type { Battle } from '../core/battle';
import { airborne, markTargetX } from '../foes/boss';
import { popThreat, threatRadius } from '../foes/threats';
import { damage, strength } from './damage';
import { drawIn, ignite, plant } from './ground';
import { isBoss, statsOf } from './state';
import { freeze } from './statuses';
import { definitions, radiusOf } from './targeting';
import { crowd } from './crowd';

const { gun } = TUNING;
const colourStat = { red: 'damage-red', green: 'damage-green', blue: 'damage-blue' } as const;
const REACH = 1200;
export const shotKind = (robot: RobotId): PowerKind => SET_DEFS.find(s => s.id === robot)?.shot ?? 'ball';

/** A fixed amount from a card or part, which keeps up with the robot: it never falls below its share of what the weapons do. `source` is the weapon that deals it, so a helper's light gun does not make a card weak. */
export const atLeast = (run: Battle, amount: number, source = 0) => Math.max(amount, worth(run, amount * COMBAT.flatSeconds) * (source ? strength(run, 0) / strength(run, source) : 1));

/** What all weapons together do in this many seconds, in the terms `damage` takes for the main gun. It grows with every rank, card and upgrade. */
export function worth(run: Battle, seconds: number) {
  const { worth: known } = run.combat;
  if (known.tick === run.state.tick) return known.value * seconds;
  const { stats } = run.build, { weapons } = run.state;
  let total = 0, main = 1;
  for (let slot = 0; slot < weapons.length; slot++) {
    const w = statsOf(run, slot), scale = (w.power ?? 1) * stats[colourStat[definitions.get(weapons[slot]!.weapon)!.colour]];
    if (!slot) main = scale;
    // Count the piercing line as two targets for card and Power Shot scaling.
    total += scale * (w.dps ? w.dps * ((w.beams ?? 1) + (w.fullLine ?? 0)) * (1 + (w.rampMax ?? 1)) / 2 : (w.damage ?? 0) * (w.count ?? 1) * 60 / (w.cooldown ?? 60));
  }
  known.tick = run.state.tick;
  known.value = total / main * stats['fire-rate'];
  return known.value * seconds;
}

function strike(run: Battle, i: number, amount: number, chill = false) {
  const { state: s, build } = run, { hp } = s.enemies;
  if (hp[i]! <= 0) return 0;
  run.piercing = true;
  damage(run, 0, i, amount * (s.boss?.stunned && isBoss(run, i) ? POWER.stunned : 1), false);
  run.piercing = false;
  const cold = chill && build.hooks.get('power-freeze');
  if (cold && hp[i]! > 0) freeze(run, 0, i, cold.params.ticks!);
  return Number(hp[i] === 0);
}

/** Hits everything in a circle: machines, open boss marks, and other threats. */
export function blastAll(run: Battle, x: number, y: number, radius: number, amount: number, chill = false) {
  const count = run.grid.circle(x, y, radius), hit = Array.from(run.grid.matches.subarray(0, count));
  let kills = 0;
  for (const i of hit) kills += strike(run, i, amount, chill);
  breakMarks(run, x, y, radius * 0.5);
  // One bomb can set off the next, so look again after each.
  for (let j = 0; j < run.state.threats.length; j++) {
    const t = run.state.threats[j]!, reach = radius + threatRadius(t) * 0.5;
    if ((t.x - x) * (t.x - x) + (t.y - y) * (t.y - y) <= reach * reach) { popThreat(run, j); j = -1; }
  }
  return kills;
}

function breakMarks(run: Battle, x: number, y: number, reach: number) {
  const marks = run.state.boss?.duel ? undefined : run.state.boss?.attack?.marks;
  let broke = false;
  if (marks) for (let i = 0; i < marks.length; i++) {
    const at = markTargetX(run, i), mark = marks[i]!, r = mark.radius + reach;
    if (at === null || (at - x) * (at - x) + (mark.y - y) * (mark.y - y) > r * r) continue;
    mark.lit = mark.need;
    markHit(run);
    broke = true;
  }
  return broke;
}

function refund(run: Battle, share: number) {
  run.state.power.charge = Math.min(1, run.state.power.charge + share);
}

/** All kills of one shot together give back no more than `refundMax`. */
function reward(run: Battle, kills: number) {
  const { progress } = run.combat, share = Math.min(POWER.refundMax - progress.refunded, kills * POWER.refund);
  progress.refunded += share;
  refund(run, share);
}

/** What cards add to the place a shot lands. */
function aftershock(run: Battle, x: number, y: number, radius: number, amount: number) {
  const { hooks } = run.build;
  const fire = hooks.get('power-burn')?.params, pulls = hooks.get('power-pull')?.each, echo = hooks.get('power-echo')?.params;
  if (pulls) {
    // The card reaches as far as the blast allows, the helmet always the same way. With both, the farther reach and the stronger pull count.
    let reach = 0, distance = 0;
    for (const p of pulls) {
      reach = Math.max(reach, p.radius ?? radius * p.reach!);
      distance = Math.max(distance, p.distance ?? p.pull!);
    }
    drawIn(run, 0, x, y, reach, distance, {});
  }
  if (fire) ignite(run, 0, x, y, radius, amount * fire.share!, fire.ticks!);
  if (echo) plant(run, 0, x, y, radius, amount * echo.share!, COMBAT.echoTicks);
}

function burst(run: Battle, x: number, y: number, radius: number, amount: number, perfect: boolean) {
  const { state: s } = run, kills = blastAll(run, x, y, radius, amount, true);
  reward(run, kills);
  run.emit({ tick: s.tick, kind: 'power-hit', shot: s.power.kind, x, y, radius, kills, perfect });
  aftershock(run, x, y, radius, amount);
}

function beam(run: Battle, dx: number, dy: number, radius: number, amount: number, perfect: boolean) {
  const { state: s } = run, e = s.enemies;
  let kills = 0, first = -1, near = Infinity;
  for (let i = 0; i < e.count; i++) {
    const ex = e.x[i]! - gun.x, ey = e.y[i]! - gun.y, along = ex * dx + ey * dy;
    if (along <= 0 || e.y[i]! < 0 || e.hp[i]! <= 0 || Math.abs(ex * dy - ey * dx) > radius + radiusOf(e, i)) continue;
    if (along < near) { near = along; first = i; }
    kills += strike(run, i, amount, true);
  }
  const marks = s.boss?.duel ? undefined : s.boss?.attack?.marks;
  if (marks) for (let i = 0; i < marks.length; i++) {
    const at = markTargetX(run, i), mark = marks[i]!;
    if (at === null) continue;
    const mx = at - gun.x, my = mark.y - gun.y;
    if (mx * dx + my * dy > 0 && Math.abs(mx * dy - my * dx) <= mark.radius + radius) { mark.lit = mark.need; markHit(run); }
  }
  for (let j = 0; j < s.threats.length; j++) {
    const t = s.threats[j]!, tx = t.x - gun.x, ty = t.y - gun.y;
    if (tx * dx + ty * dy > 0 && Math.abs(tx * dy - ty * dx) <= radius + threatRadius(t)) { popThreat(run, j); j = -1; }
  }
  reward(run, kills);
  const x = first < 0 ? gun.x + dx * REACH : e.x[first]!, y = first < 0 ? gun.y + dy * REACH : e.y[first]!;
  run.emit({ tick: s.tick, kind: 'power-hit', shot: 'beam', x, y, radius, kills, perfect });
  if (first >= 0) aftershock(run, x, y, 85, amount);
}

interface Goal { x: number; y: number; vx: number; vy: number }

/** What the next shot is for, or null to save it. */
function choose(run: Battle): Goal | null {
  const { threats, boss, enemies: e, power } = run.state;
  let bomb: Goal | null = null, far = false;
  for (const t of threats) if (t.kind === 'bomb') {
    far = true;
    if (t.y > POWER.low && (!bomb || t.y > bomb.y)) bomb = t;
  }
  if (bomb) return bomb;
  const marks = boss?.attack?.marks;
  if (marks) for (let i = 0; i < marks.length; i++) {
    const x = markTargetX(run, i);
    if (x !== null) return { x, y: marks[i]!.y, vx: 0, vy: 0 };
  }
  const k = boss ? e.id.indexOf(boss.id) : -1, foe = k >= 0 && k < e.count && e.y[k]! > 0 ? { x: e.x[k]!, y: e.y[k]!, vx: 0, vy: 0 } : null;
  if (foe && boss!.stunned) return foe;
  for (const t of threats) if (t.kind !== 'bomb' && t.x > 40 && t.x < FIELD_W - 40) return t;
  // A bomb will need it in a moment.
  if (far) return null;
  const { i, n } = crowd(run, POWER.near);
  if (i >= 0 && (n >= POWER.crowd || (!foe && power.waited >= POWER.patience))) return { x: e.x[i]!, y: e.y[i]!, vx: 0, vy: e.y[i]! - e.prevY[i]! };
  return foe;
}

/** Straight at the target, ahead of it when it moves. */
function direction(goal: Goal, speed: number) {
  let x = goal.x - gun.x, y = goal.y - gun.y;
  if (speed) for (let n = 0; n < 3; n++) {
    const ticks = Math.sqrt(x * x + y * y) / speed;
    x = goal.x + goal.vx * ticks - gun.x;
    y = Math.min(-20, goal.y + goal.vy * ticks - gun.y);
  }
  const length = Math.sqrt(x * x + y * y) || 1;
  return { x: x / length, y: y / length };
}

/** The robot's own decision, once a tick while it plays by itself. */
export function drivePower(run: Battle) {
  const { power } = run.state;
  if (power.charge < 1) return;
  if (!power.windup) {
    power.waited++;
    if (power.waited % 6 !== 1) return;
    const goal = choose(run);
    if (!goal) return;
    power.windup = 1;
    power.to = { x: goal.x, y: goal.y };
    return;
  }
  // What it points at may move or fall while the shot winds up.
  const last = ++power.windup >= POWER.windup, goal = last || power.windup % 4 === 0 ? choose(run) : null;
  if (goal) power.to = { x: goal.x, y: goal.y };
  if (!last) return;
  // Nothing to hit while the boss is up in the air. The shot waits for him.
  if (!goal && airborne(run)) {
    power.windup = power.waited = 0;
    power.to = null;
    return;
  }
  firePower(run, goal ?? { ...power.to!, vx: 0, vy: 0 });
}

export function firePower(run: Battle, goal: Goal) {
  const { state: s, build: { stats, hooks } } = run, { power } = s, { kind } = power;
  const perfect = ++power.shots % POWER.golden === 0, size = stats['power-size'] * (perfect ? POWER.perfect.radius : 1);
  const amount = worth(run, POWER[kind].seconds) * stats['power-damage'] * (perfect ? POWER.perfect.damage : 1);
  power.charge = power.windup = power.waited = run.combat.progress.refunded = 0;
  power.to = null;
  if (perfect) {
    run.perfects++;
    refund(run, hooks.get('power-chain')?.params.refund ?? POWER.perfect.refund);
    power.rush = hooks.get('power-rush')?.params.ticks ?? 0;
  }
  const aimed = direction(goal, kind === 'beam' ? 0 : POWER[kind].speed);
  const fan = hooks.get('power-fan')?.params;
  run.emit({ tick: s.tick, kind: 'power-fire', shot: kind, perfect, to: { x: gun.x + aimed.x * REACH, y: gun.y + aimed.y * REACH } });
  for (const lean of fan ? [0, -fan.spread!, fan.spread!] : [0]) {
    const length = Math.sqrt(1 + lean * lean), dx = (aimed.x - aimed.y * lean) / length, dy = (aimed.y + aimed.x * lean) / length;
    const share = lean ? amount * fan!.share! : amount;
    if (kind === 'beam') {
      if (lean) run.emit({ tick: s.tick, kind: 'power-fire', shot: kind, perfect, to: { x: gun.x + dx * REACH, y: gun.y + dy * REACH } });
      beam(run, dx, dy, POWER.beam.radius * size, share, perfect);
    } else {
      const { speed, radius } = POWER[kind];
      power.flights.push({
        id: run.nextId++, x: gun.x, y: gun.y, prevX: gun.x, prevY: gun.y, vx: dx * speed, vy: dy * speed,
        radius: radius * size, damage: share, perfect, age: 0, back: false, cut: [],
      });
    }
  }
  powerQuirk(run, goal.x, goal.y, perfect);
}

/** True when it touches something that sets it off. */
function touches(run: Battle, f: PowerFlight, reach: number) {
  const { enemies: e, threats, boss } = run.state;
  for (const t of threats) {
    const r = reach + threatRadius(t);
    if ((t.x - f.x) * (t.x - f.x) + (t.y - f.y) * (t.y - f.y) <= r * r) return true;
  }
  for (let i = 0; i < e.count; i++) {
    if (e.hp[i]! <= 0 || e.y[i]! < 0) continue;
    const r = reach + radiusOf(e, i), dx = e.x[i]! - f.x, dy = e.y[i]! - f.y;
    if (dx * dx + dy * dy <= r * r) return true;
  }
  return !!boss?.attack && breakMarks(run, f.x, f.y, reach);
}

function cut(run: Battle, f: PowerFlight) {
  const { enemies: e, threats, power, tick } = run.state;
  const before = f.cut.length;
  let kills = 0;
  for (let i = 0; i < e.count; i++) {
    if (e.hp[i]! <= 0 || e.y[i]! < 0 || f.cut.includes(e.id[i]!)) continue;
    const r = f.radius + radiusOf(e, i), dx = e.x[i]! - f.x, dy = e.y[i]! - f.y;
    if (dx * dx + dy * dy > r * r) continue;
    f.cut.push(e.id[i]!);
    kills += strike(run, i, f.damage, true);
  }
  breakMarks(run, f.x, f.y, f.radius);
  for (let j = 0; j < threats.length; j++) {
    const t = threats[j]!, r = f.radius + threatRadius(t);
    if ((t.x - f.x) * (t.x - f.x) + (t.y - f.y) * (t.y - f.y) <= r * r) { popThreat(run, j); j = -1; }
  }
  if (f.cut.length === before) return;
  reward(run, kills);
  run.emit({ tick, kind: 'power-hit', shot: power.kind, x: f.x, y: f.y, radius: f.radius, kills, perfect: f.perfect });
  if (!before) aftershock(run, f.x, f.y, 85, f.damage);
}

export function tickPower(run: Battle) {
  const { power, tick } = run.state, { stats } = run.build;
  if (power.rush) power.rush--;
  if (power.charge < 1) {
    // A whole number of steps, so rounding never leaves it a hair short of full.
    power.charge = Math.min(1, power.charge + stats['power-rate'] / POWER.charge);
    if (power.charge > 1 - 1e-9) { power.charge = 1; run.emit({ tick, kind: 'power-ready' }); }
  }
  for (let j = power.flights.length - 1; j >= 0; j--) {
    const f = power.flights[j]!;
    f.prevX = f.x;
    f.prevY = f.y;
    f.age++;
    if (power.kind === 'disc') {
      const { speed, turnAt } = POWER.disc;
      if (f.age === turnAt) { f.back = true; f.cut.length = 0; }
      if (f.back) {
        const dx = gun.x - f.x, dy = gun.y - f.y, length = Math.sqrt(dx * dx + dy * dy);
        if (length <= speed) { power.flights.splice(j, 1); continue; }
        f.vx = dx / length * speed;
        f.vy = dy / length * speed;
      }
      f.x += f.vx;
      f.y += f.vy;
      cut(run, f);
      continue;
    }
    f.x += f.vx;
    f.y += f.vy;
    if (f.y < -60 || f.x < -60 || f.x > 600) { power.flights.splice(j, 1); continue; }
    if (f.y > 0 && touches(run, f, power.kind === 'ball' ? POWER.ball.body : POWER.rocket.body)) {
      power.flights.splice(j, 1);
      burst(run, f.x, f.y, f.radius, f.damage, f.perfect);
    }
  }
}

/** The place the robot's skill comes down. */
export function dropSkill(run: Battle, x: number, y: number) {
  const { starter, seconds, radius } = POWER.drop;
  blastAll(run, x, y, radius, worth(run, starter[run.state.config.gunTier - 1] ?? seconds));
}
