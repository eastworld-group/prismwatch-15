import { markHit } from './quirks';
import type { AimState, Command } from '../../contracts';
import { bossFocus, BOSS, ENEMIES, FALLS, TUNING } from '../../data';
import type { Battle } from '../core/battle';
import { markTargetX, tangled } from '../foes/boss';
import { fallSpeed } from '../foes/fall';
import { statsOf } from './state';
import { damage } from './damage';
import { launchFromRack } from './launch';
import { radiusOf, shut } from './targeting';
import { atLeast } from './power';

// Immutable lookups shared by every active body in the frame.
const foes = ENEMIES, curves = FALLS, baseline = TUNING.baseLine;
const { gun, lock } = TUNING;
const lowestAim = gun.y - 60;

export function aimCommand(run: Battle, c: Command) {
  const { aim, tick } = run.state;
  const { tracking } = run.combat.progress;
  const warning = run.state.boss?.attack;
  if (warning?.focus !== undefined && (c.kind === 'aim' || c.kind === 'auto-aim')) warning.focus = -1;
  if (c.kind === 'speed') aim.speed = c.speed;
  if (c.kind === 'auto-aim') {
    aim.auto = c.enabled;
    // Whoever switches to automatic wants it now, not after the last touch has worn off.
    if (c.enabled) aim.handUntil = Math.min(aim.handUntil, tick);
  }
  if (c.kind === 'aim') {
    tracking.hand = { x: Math.round(c.x), y: Math.min(lowestAim, Math.round(c.y)) };
    if (!tangled(run)) {
      aim.x = tracking.hand.x;
      aim.y = tracking.hand.y;
    }
    tracking.target = 0;
    tracking.speed = bossFocus(run.state) ? 1 : aim.speed ?? 1;
    aim.handUntil = tick + (aim.auto && run.state.config.revision25 ? lock.autoHandTicks : lock.handTicks) * tracking.speed;
  }
}

// Rotate by at most one angular step. Comparing tan(angle) via cross/dot also
// lets us land exactly on the desired ray, even when the target is very close.
function turn(aim: AimState, dx: number, dy: number, limit: number) {
  const ax = aim.x - gun.x, ay = aim.y - gun.y;
  const cross = ax * dy - ay * dx, dot = ax * dx + ay * dy;
  const aligned = Math.abs(cross) <= limit * dot;
  if (!aligned) {
    const step = cross < 0 ? -limit : limit;
    const length = Math.sqrt(1 + step * step);
    dx = (ax - ay * step) / length;
    dy = (ay + ax * step) / length;
  }
  const scale = Math.max(1, (lowestAim - gun.y) / dy);
  aim.x = gun.x + dx * scale;
  aim.y = gun.y + dy * scale;
  return aligned;
}

// Missile speed grows linearly with height fallen. Integrate reciprocal speed
// over the remaining descent with a midpoint and both endpoints (Simpson's rule).
function landingTicks(height: number, vy: number, falls: (typeof curves)[number]) {
  if (!vy) return Infinity;
  if (!falls) return height / vy;
  const [from, to] = falls, now = to - (to - from) * height / baseline;
  return height / vy * (1 + 8 * now / (now + to) + now / to) / 6;
}

// Solve |position + velocity * t| = slugSpeed * t for the first future contact.
function flight(dx: number, dy: number, vx: number, vy: number, speed: number) {
  const dot = dx * vx + dy * vy, distance2 = dx * dx + dy * dy;
  const closing = speed * speed - vx * vx - vy * vy;
  return closing > 0 ? distance2 / (Math.sqrt(dot * dot + closing * distance2) - dot) : 0;
}

function steer(run: Battle, auto: boolean) {
  const { aim, enemies: e, boss, weapons } = run.state;
  const { tracking } = run.combat.progress;
  if (auto) tracking.hand = null;
  const hand = tracking.hand;
  if (!auto && !hand) return;
  const hx = hand ? hand.x - gun.x : 0, hy = hand ? hand.y - gun.y : 0;
  const speed = aim.speed ?? 1;
  // Beams and rails hit instantly. Seekers steer themselves after launch.
  const slugSpeed = weapons[0]!.weapon === 'popgun' ? statsOf(run, 0).speed! : 0;
  let best = 0, score = Infinity, x = 0, y = 0;
  const marks = boss?.attack?.marks;
  // Negative ids identify marks. Enemy ids stay stable when the pool moves a slot.
  const count = marks ? marks.length : e.count;
  for (let i = 0; i < count; i++) {
    let dx: number, dy: number, id: number, wait: number;
    if (marks) {
      const target = markTargetX(run, i);
      if (target === null) continue;
      dx = target - gun.x;
      dy = marks[i]!.y - gun.y;
      id = -1 - i;
      wait = i;
    } else {
      if (e.hp[i]! <= 0 || e.y[i]! < 0 || e.y[i]! >= gun.y) continue;
      dx = e.x[i]! - gun.x;
      dy = e.y[i]! - gun.y;
      id = e.id[i]!;
      const kind = foes[e.kind[i]!]!.id;
      const missile = curves[e.kind[i]!]!;
      const vy = fallSpeed(run, i);
      // A closed Shutter waits until there is nothing else, or until it opens.
      wait = kind === 'bomber' || shut(e, i) ? Infinity : landingTicks(baseline - e.y[i]!, vy, missile);
      if (slugSpeed) {
        const vx = missile ? e.vx[i]! : e.x[i]! - e.prevX[i]!;
        const fall = kind === 'bomber' && e.y[i] === e.prevY[i] ? 0 : vy;
        const ticks = flight(dx, dy, vx, fall, slugSpeed);
        dx += vx * ticks;
        dy += fall * ticks;
      }
    }
    if (dy >= 0 || Math.abs(dx) > -dy * lock.widest) continue;
    if (hand) {
      const dot = hx * dx + hy * dy;
      if (dot <= 0) continue;
      // Measure from the requested direction so repeated corrections cannot drift.
      const offset = (hx * dy - hy * dx) / dot;
      wait = Math.abs(offset);
      if (wait > lock.assistWidth[speed]) continue;
      const fade = Math.min(1, (1 - wait / lock.assistWidth[speed]) / lock.assistFade);
      const correction = offset * lock.assistShare[speed] * fade;
      dx = hx - hy * correction;
      dy = hy + hx * correction;
      if (id === tracking.target) wait = -1;
    } else if (!marks && id === tracking.target) wait -= lock.switchTicks;
    const winsTie = id === tracking.target || (best !== tracking.target && id < best);
    if (!best || wait < score || (wait === score && winsTie)) {
      best = id;
      score = wait;
      x = dx;
      y = dy;
    }
    if (auto && marks) break;
  }
  if (best !== tracking.target) tracking.aligned = false;
  tracking.target = best;
  if (best) {
    let limit: number = hand ? lock.assistTurn : lock.autoTurn;
    if (auto && slugSpeed && !marks && !tracking.aligned) {
      const ax = aim.x - gun.x, ay = aim.y - gun.y;
      if (Math.abs(ax * y - ay * x) < lock.slugFineWidth * (ax * x + ay * y)) limit = lock.slugTurn;
    }
    tracking.aligned = turn(aim, x, y, tangled(run) ? limit * BOSS.tangledTurn : limit);
  } else if (hand && tangled(run)) {
    turn(aim, hx, hy, lock.assistTurn * BOSS.tangledTurn);
  } else if (hand) {
    aim.x = hand.x;
    aim.y = hand.y;
  }
}

export function updateAim(run: Battle) {
  const { aim, enemies: e, tick, boss } = run.state;
  // Preserve the remaining real time when speed changes, including forced x1 warnings.
  const { tracking } = run.combat.progress;
  const speed = bossFocus(run.state) ? 1 : aim.speed ?? 1;
  if (tracking.speed !== speed) {
    if (aim.handUntil > tick) aim.handUntil = tick + (aim.handUntil - tick) * speed / tracking.speed;
    tracking.speed = speed;
  }
  const auto = aim.auto && tick >= aim.handUntil;
  const warning = boss?.attack, focus = warning?.focus ?? -1;
  const targetX = focus < 0 ? null : markTargetX(run, focus);
  if (warning && targetX !== null) {
    // Follow the actual moving part until it breaks, closes or the player aims away.
    // On a mirror attack the reflected ray still has to cross the selected part.
    aim.x = targetX;
    aim.y = warning.marks[focus]!.y;
    tracking.aligned = true;
    tracking.target = -1 - focus;
  } else {
    if (warning && focus >= 0) warning.focus = -1;
    steer(run, auto);
  }
  const ax = aim.x - gun.x, ay = aim.y - gun.y;
  const length = Math.sqrt(ax * ax + ay * ay);
  const width = lock.halfWidth * run.build.stats['lock-width'];
  const echo = run.build.hooks.get('lock-echo');
  for (let i = 0; i < e.count; i++) {
    const dx = e.x[i]! - gun.x, dy = e.y[i]! - gun.y;
    const dot = dx * ax + dy * ay;
    const inside = dot > 0 && Math.abs(dx * ay - dy * ax) <= width * dot + radiusOf(e, i) * length;
    const visible = e.y[i]! >= 0 && e.hp[i]! > 0;
    if (visible && inside && echo) e.lockUntil[i] = tick + 1 + echo.params.ticks! * echo.copies;
    e.lit[i] = Number(visible && (inside || tick < e.lockUntil[i]!));
  }
  const marks = boss?.attack?.marks;
  if (boss?.duel || !marks || (boss?.attack?.tap && !auto)) return;
  let numbered = false;
  for (let i = 0; i < marks.length; i++) {
    // One number after the other: a ray that crosses them all fills only the first that is not done.
    if (marks[i]!.gesture === 'order' && marks[i]!.lit < marks[i]!.need) {
      if (numbered) continue;
      numbered = true;
    }
    const target = markTargetX(run, i);
    if (target === null) continue;
    const mark = marks[i]!, dx = target - gun.x, dy = mark.y - gun.y;
    if (dx * ax + dy * ay > 0 && Math.abs(dx * ay - dy * ax) <= mark.radius * length) {
      mark.lit = Math.min(mark.need, mark.lit + (auto && i !== focus ? BOSS.autoFill : 1));
      if (mark.lit === mark.need) {
        if (warning && i === focus) {
          warning.focus = -1;
          run.bossClock.taps.counter = 1;
        }
        markHit(run);
      }
    }
  }
}

export function periodicEffects(run: Battle) {
  const { enemies: e } = run.state;
  const { hooks } = run.build, { progress } = run.combat;
  hooks.get('reserve-rack')?.each.forEach((rack, own) => {
    if ((progress.rackTicks[own] = (progress.rackTicks[own] ?? 0) + 1) < rack.cooldown!) return;
    let count = 0;
    const locked = run.combat.victims;
    for (let i = 0; i < e.count; i++) if (e.lit[i] && e.hp[i]! > 0) locked[count++] = i;
    // It waits for something to fire at.
    if (count) progress.rackTicks[own] = 0;
    for (let j = 0; count && j < rack.missiles!; j++) {
      launchFromRack(run, 0, locked[j % count]!, atLeast(run, rack.damage!), j, true);
    }
  });
  hooks.get('pressure-valve')?.each.forEach((valve, own) => {
    if ((progress.valveTicks[own] = (progress.valveTicks[own] ?? 0) + 1) < valve.every!) return;
    progress.valveTicks[own] = 0;
    for (let i = 0; i < e.count; i++) {
      if (e.y[i]! >= 0) damage(run, 0, i, atLeast(run, valve.damage!), true);
    }
  });
}
