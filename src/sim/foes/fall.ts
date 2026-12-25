import { district } from '../../data/tour';
import { TICKS_PER_SECOND } from '../../contracts';
import { COMBAT, ELITE, ENEMIES, FALLS, FOES, TUNING } from '../../data';
import { radiusOf } from '../combat/targeting';
import type { Battle } from '../core/battle';

// Immutable lookups shared by every active body in the frame.
const foes = ENEMIES, curves = FALLS, baseline = TUNING.baseLine;
const { held } = FOES;
const meteor = foes.findIndex(enemy => enemy.id === 'meteor');
export function tooHeavy(run: Battle, i: number) {
  const kind = run.state.enemies.kind[i]!;
  return kind === meteor || foes[kind]!.radius >= COMBAT.gravity.heavyRadius;
}

const speedPerTick = foes.map(enemy => enemy.speed / TICKS_PER_SECOND);

/** How well cold and pushes still hold this machine: 1 when new, 0 once it is used to them. A meteor is too heavy for most of it. */
export function gripOn(run: Battle, i: number) {
  const [from, gone] = held;
  return (run.state.enemies.kind[i] === meteor ? FOES.meteor.grip : 1) * Math.max(0, Math.min(1, (gone - run.state.enemies.held[i]!) / (gone - from)));
}

/** What cold leaves of any movement of its own. */
const pace = (run: Battle, i: number) => run.state.enemies.slow[i] === 1 ? 1 : 1 - (1 - run.state.enemies.slow[i]!) * gripOn(run, i);

/** The winding path of a Crawler. It hangs in the sky, so every link takes the same turns. `landingX` is its middle. */
export function pathX(middle: number, y: number) {
  const { wide, period } = FOES.crawler, t = ((y / period) % 1 + 1) % 1, side = 1 - 4 * Math.abs((t + 0.25) % 1 - 0.5);
  return middle + wide * side * (1.5 - 0.5 * side * side);
}

/** A link hurries after the one in front, or waits for it. It never stops, whatever happens to that one. */
function follow(run: Battle, i: number) {
  const { enemies: e } = run.state, { hurry, wait } = FOES.crawler, k = e.link[i] ? e.id.indexOf(e.link[i]!) : -1;
  return k < 0 || k >= e.count ? 1 : Math.max(wait, Math.min(hurry, (e.y[k]! - e.y[i]!) / (radiusOf(e, k) + radiusOf(e, i))));
}

/** Thrown up, slower and slower: what this tick of the `ticks` is worth. Cold slows it too. Never above the edge of the field. */
function climb(run: Battle, i: number, up: number, ticks: number) {
  const { enemies: e } = run.state, left = e.timer[i]!, part = Math.min(left, pace(run, i));
  e.timer[i] = left - part;
  e.vx[i] = part ? (e.landingX[i]! - e.x[i]!) * part / left : 0;
  return Math.min(0, Math.max(-2 * up * (left - part / 2) * part / (ticks * ticks), radiusOf(e, i) - e.y[i]!));
}

/** Speed as it falls now, or with `free` as if nothing held it. */
export function fallSpeed(run: Battle, i: number, free = false) {
  const e = run.state.enemies;
  const kind = e.kind[i]!, id = foes[kind]!.id, falls = curves[kind];
  let dy = speedPerTick[kind]! * run.rules.speed * (free ? 1 : pace(run, i)) * (e.elite[i] ? ELITE.speed * run.rules.eliteSpeed : 1) * (e.drummed[i] ? FOES.drummer.faster : 1);
  if (e.elite[i] && run.state.config.endless && run.state.config.revision17) dy *= district(run.state.wave)?.speed ?? 1;
  if (falls) dy *= falls[0] + (falls[1] - falls[0]) * Math.max(0, e.y[i]! / baseline);
  else if (id === 'sandbag' && e.timer[i]) dy *= FOES.sandbag.faster;
  else if (id === 'brake-star' && e.timer[i]) dy *= FOES.brakeStar.slower;
  else if (id === 'nest-egg') dy *= FOES.nestEgg.speed[e.timer[i]!]!;
  else if (id === 'crawler') dy *= follow(run, i);
  return dy;
}

export function fallVelocity(run: Battle, i: number) {
  const e = run.state.enemies, id = foes[e.kind[i]!]!.id;
  // Thrown by a Pinwheel, and only then a dart like any other.
  if (id === 'dart' && e.timer[i]! > 0) return climb(run, i, FOES.pinwheel.up, FOES.pinwheel.ticks);
  const dy = fallSpeed(run, i);
  if (curves[e.kind[i]!]) {
    const remaining = baseline - e.y[i]!;
    // Interpolate by remaining height so a freeze or a push cannot change the landing point.
    const share = remaining > 0 ? Math.min(1, dy / remaining) : 1;
    e.vx[i] = (e.landingX[i]! - e.x[i]!) * share;
  } else if (id === 'skipper') {
    e.vx[i] = dy * (e.landingX[i]! > e.x[i]! ? FOES.skipSlope : -FOES.skipSlope);
  } else if (id === 'pip') {
    // Only during a hop, so that whatever pulls it otherwise meets no resistance.
    const step = e.timer[i]! % 1 ? FOES.pip.speed * e.slow[i]! : 0, left = e.landingX[i]! - e.x[i]!;
    e.vx[i] = Math.max(-step, Math.min(step, left));
    if (step && Math.abs(left) < 0.5) e.timer[i]! += 0.5;
  } else if (id === 'spring-box') {
    if (e.timer[i]! > 0) {
      const up = climb(run, i, FOES.springBox.up, FOES.springBox.ticks);
      if (!e.timer[i]) e.timer[i] = -1;
      return up;
    }
    e.vx[i] = 0;
  } else if (id === 'crawler') {
    const turn = FOES.crawler.turn * pace(run, i);
    e.vx[i] = Math.max(-turn, Math.min(turn, pathX(e.landingX[i]!, e.y[i]! + dy) - e.x[i]!));
  }
  return dy;
}

export function advanceEnemies(run: Battle) {
  const e = run.state.enemies;
  for (let i = 0; i < e.count; i++) {
    e.prevX[i] = e.x[i]!;
    e.prevY[i] = e.y[i]!;
    const { slamAt, startY, rise, gather } = run.combat.burns;
    if (slamAt[i]! > run.state.tick) {
      const left = slamAt[i]! - run.state.tick;
      const progress = 1 - (left - 1) / (COMBAT.gravity.ticks - 1);
      e.y[i] = Math.min(e.y[i]!, startY[i]! - rise[i]! * progress * (2 - progress));
      e.x[i]! += (gather[i]! - e.x[i]!) / left;
      e.held[i]! += fallSpeed(run, i, true);
      continue;
    }
    if (e.slow[i]! < 1) e.held[i]! += fallSpeed(run, i, true) - fallSpeed(run, i);
    e.y[i]! += fallVelocity(run, i);
    e.x[i]! += e.vx[i]!;
  }
}
