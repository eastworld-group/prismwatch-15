import { FIELD_W, PROJECTILE_KINDS, TICKS_PER_SECOND, type FusionColour, type ProjectileKind } from '../../contracts';
import { COMBAT, TUNING } from '../../data';
import { Q, type QuirkKey } from '../../data/quirks';
import type { Battle } from '../core/battle';
import { damage, splash } from './damage';
import { lift } from './fronts';
import { launch, salvo } from './launch';
import { worth } from './power';
import { edge } from './rays';
import { mend, raiseBarrier } from './skills';
import { alight, isBoss, WALL } from './state';
import { freeze, refreshSlow } from './statuses';
import { radiusOf } from './targeting';

const { gun, baseLine } = TUNING;
type Traits = Partial<Record<QuirkKey, number>>;
export const traits = (r: Battle): Traits | undefined => r.build.hooks.get('quirk')?.params;

// Fractional credit stays with its own trigger. Four ordinary opportunities give five with Odd Socks.
function due(r: Battle, key: QuirkKey, every = 1) {
  const c = r.combat.progress.clocks;
  const n = (c[key] ?? 0) + (traits(r)?.odd ? Q.odd : 1);
  c[key] = n % every;
  return Math.floor(n / every);
}
function pulse(r: Battle, x: number = gun.x, y: number = gun.y, colour: FusionColour = 'yellow', radius: number = Q.flash) {
  r.emit({ tick: r.state.tick, kind: 'splash', x, y, radius, colour });
}
function arc(r: Battle, x: number, y: number, tx: number, ty: number, colour: FusionColour = 'cyan') {
  r.emit({ tick: r.state.tick, kind: 'arc', from: { x, y }, to: { x: tx, y: ty }, colour, rail: true });
}

// Only suppress a kill when its own effect would feed itself.
// The first two death flags (0 and 1) belong to ordinary direct and secondary hits.
export const POP = 2, CURTAIN = 3, WIDER = 4;
export function extra(r: Battle, i: number, amount: number, source = 0) {
  damage(r, source, i, amount, true, 'yellow');
}
function area(r: Battle, x: number, y: number, radius: number, amount: number) {
  pulse(r, x, y, 'yellow', Math.min(radius, Q.maxFlash));
  splash(r, 0, x, y, radius, amount, 'yellow', -1, true);
}
function line(r: Battle, x: number, y: number, tx: number, ty: number, amount: number) {
  const e = r.state.enemies, dx = tx - x, dy = ty - y, length = dx * dx + dy * dy;
  arc(r, x, y, tx, ty);
  for (let i = 0; i < e.count; i++) {
    if (e.hp[i]! <= 0 || e.y[i]! < 0) continue;
    const ox = e.x[i]! - x, oy = e.y[i]! - y, t = Math.max(0, Math.min(1, (ox * dx + oy * dy) / (length || 1)));
    const a = ox - t * dx, b = oy - t * dy, radius = Q.line + radiusOf(e, i);
    if (a * a + b * b <= radius * radius) extra(r, i, amount);
  }
}
// A ready attack waits for a target. Missed ticks never build up a second attack.
function attackTarget(r: Battle, key: 'castle' | 'comet' | 'box' | 'drop' | 'order') {
  const c = r.combat.progress.clocks, period = Q[key];
  const start = key === 'castle' || key === 'comet' ? period / 2 : 0;
  const passed = c[key] = Math.min(period, (c[key] ?? start) + (traits(r)?.odd ? Q.odd : 1));
  if (passed < period) return -1;
  const e = r.state.enemies;
  let best = -1;
  for (let i = 0; i < e.count; i++) if (e.y[i]! >= 0 && e.hp[i]! > (e.hp[best] ?? 0)) best = i;
  if (best >= 0) c[key] = 0;
  return best;
}
function repair(r: Battle, amount: number) {
  mend(r, amount);
  pulse(r, gun.x, baseLine, 'cyan');
}
function burn(r: Battle, i: number, amount: number, popcorn = false) {
  const e = r.state.enemies, b = r.combat.burns;
  if (alight(r, i) && b.burnDps[i]! >= amount) return;
  b.burningId[i] = e.id[i]!;
  r.combat.marks.ember[i] = popcorn ? e.id[i]! : 0;
  b.burnDps[i] = amount;
  b.burnUntil[i] = r.state.tick + Q.burn;
  b.burnSource[i] = 0;
}
export function killed(r: Battle, i: number, wall: boolean, cause: number) {
  const q = traits(r);
  if (!q) return;
  const { enemies: e, tick, maxHp } = r.state, c = r.combat.progress.clocks;
  const x = e.x[i]!, y = e.y[i]!;
  if (q.talk && cause !== WIDER) c.kills = Math.min(Q.cap, (c.kills ?? 0) + due(r, 'talk'));
  if (q.plate && wall && due(r, 'plate', Q.wall)) {
    const hp = maxHp * Q.plate * q.plate;
    raiseBarrier(r, hp, hp);
    pulse(r);
  }
  if (q.hat && due(r, 'hat', Q.hat)) {
    r.draft.gainEnergy(r, Q.energy * q.hat / TUNING.energyPerPoint);
    pulse(r, x, y);
  }
  if (q.thaw && e.frozenUntil[i]! > tick && due(r, 'thaw', Q.thaw)) repair(r, Q.repair * q.thaw);
  if (alight(r, i)) {
    if (q.ash && due(r, 'ash', Q.ash)) repair(r, Q.repair * q.ash);
    if (q.pop && cause !== POP) {
      const amount = worth(r, Q.pop * q.pop * due(r, 'pop'));
      const n = r.grid.circle(x, y, Q.spread);
      for (let j = 0; j < n; j++) burn(r, r.grid.matches[j]!, amount, true);
      const before = r.deaths.count;
      area(r, x, y, Q.spread, amount);
      r.deaths.secondary.fill(POP, before, r.deaths.count);
    }
  }
  if (q.finale && cause !== CURTAIN && due(r, 'finale', Q.blades)) {
    c.passes = Q.passes;
    curtain(r);
  }
}

function curtain(r: Battle) {
  const c = r.combat.progress.clocks;
  const before = r.deaths.count;
  c.passes = c.passes! - 1;
  c.nextPass = r.state.tick + Q.gap;
  for (let j = 0; j < Q.curtain; j++) {
    const at = FIELD_W * (j + 0.5) / Q.curtain;
    arc(r, at, 0, at, Q.tip);
  }
  // A machine spanning two lanes still takes just one hit per pass.
  const e = r.state.enemies, amount = worth(r, Q.finale);
  for (let i = 0; i < e.count; i++) {
    if (e.hp[i]! > 0 && e.y[i]! >= 0 && e.y[i]! <= baseLine && e.x[i]! >= 0 && e.x[i]! <= FIELD_W) extra(r, i, amount);
  }
  r.deaths.secondary.fill(CURTAIN, before, r.deaths.count);
}

// The extra annulus must not charge Big Talk. Original victims still count.
export function widerKills(r: Battle, from: number, x: number, y: number, radius: number) {
  const e = r.state.enemies;
  for (let j = from; j < r.deaths.count; j++) {
    const i = r.deaths.enemy[j]!, dx = e.x[i]! - x, dy = e.y[i]! - y;
    if (dx * dx + dy * dy > radius * radius) r.deaths.secondary[j] = WIDER;
  }
}

export function blastSize(r: Battle, x: number, y: number, radius: number, exclude: number) {
  const q = traits(r), c = r.combat.progress.clocks;
  if (!q) return radius;
  if (q.talk && c.kills) {
    radius *= 1 + c.kills * Q.talk * q.talk;
    c.kills = 0;
    pulse(r, x, y);
  }
  if (c.wideLeft) { radius *= Q.double; c.wideLeft--; }
  if (q.brick && c.brickTick !== r.state.tick &&
      r.grid.circle(x, y, radius) + Number(exclude >= 0 && !r.state.enemies.hp[exclude]) >= Q.brick) {
    c.brickTick = r.state.tick;
    repair(r, q.brick * due(r, 'brick'));
  }
  return radius;
}
export function appetite(r: Battle, x: number, y: number, radius: number, amount: number) {
  const n = traits(r)?.eat;
  if (!n) return amount;
  const count = r.grid.circle(x, y, radius);
  if (count) pulse(r, x, y);
  return amount * (1 + count * (n > 1 ? Q.feast : Q.eat) * due(r, 'eat'));
}
/** `size` is the whole width of a rock, as the powers use it too. */
export function rock(r: Battle, i: number, amount: number, width: number) {
  const n = traits(r)?.snow;
  if (!n) return;
  const p = r.state.projectiles, flight = r.combat.progress.blades[p.id[i]!]!;
  const steps = flight.snowSteps ?? 0;
  if (steps >= Q.snowSteps) return;
  const added = Math.min(Q.snowSteps - steps, due(r, 'snow')), gain = n * added;
  flight.snowSteps = steps + added;
  flight.snowBase ??= amount;
  p.size[i] = Math.min(FIELD_W * Q.maxRockShare, (p.size[i] || width) + Q.grow * gain);
  p.damage[i]! += flight.snowBase * Q.snow * gain;
  pulse(r, p.x[i], p.y[i]);
}
export function bladeHit(r: Battle, i: number, j: number, back: boolean) {
  const q = traits(r), p = r.state.projectiles;
  if (!q || p.source[i]) return;
  let repeats = back && q.home ? q.home * due(r, 'home') : 0;
  if (q.drum && due(r, 'drum', Q.drum)) repeats += q.drum;
  if (q.saw) repeats += r.combat.progress.blades[p.id[i]!]!.spun ?? 0;
  if (repeats) {
    pulse(r, r.state.enemies.x[j], r.state.enemies.y[j]);
    extra(r, j, p.damage[i]! * repeats);
  }
}
export function spin(r: Battle, i: number, turn: boolean, width: number) {
  const n = traits(r)?.saw, p = r.state.projectiles;
  if (!n || !turn || p.source[i]) return;
  const x = p.x[i]!;
  if (Math.min(x, FIELD_W - x) > width / 2) return;
  const flight = r.combat.progress.blades[p.id[i]!]!;
  flight.spun = (flight.spun ?? 0) + n * Q.saw * due(r, 'saw');
  r.emit({ tick: r.state.tick, kind: 'bounce', x, y: p.y[i]!, colour: 'blue' });
}
export function chainEnd(r: Battle, i: number, amount: number) {
  const n = traits(r)?.grudge;
  if (!n || i < 0) return;
  pulse(r, r.state.enemies.x[i], r.state.enemies.y[i]);
  extra(r, i, amount * n * due(r, 'grudge'));
}
export function beamHit(r: Battle, slot: number, i: number, amount: number, pierced = false) {
  const q = traits(r);
  if (!q) return;
  const { enemies: e, tick } = r.state, c = r.combat.progress.clocks;
  if (q.noon && tick - (c.hurt ?? 0) >= Q.noon) extra(r, i, amount * Q.heat, slot);
  if (slot || pierced) return;
  if (q.glow) {
    const lines = r.combat.progress.lines!;
    const j = lines.next;
    lines.next = (j + 1) % lines.at.length;
    if (lines.next === lines.first) lines.first = (lines.first + 1) % lines.at.length;
    lines.at[j] = tick + Q.delay;
    lines.x[j] = e.x[i]!;
    lines.y[j] = e.y[i]!;
    lines.hit[j] = amount * Q.glow * q.glow * due(r, 'glow');
  }
  if (q.white) {
    const { rayId, rays } = r.combat.marks;
    if (rayId[i] !== e.id[i]) { rayId[i] = e.id[i]!; rays[i] = 0; }
    rays[i]! += due(r, 'white');
    if (rays[i]! >= Q.rays) {
      rays[i]! -= Q.rays;
      pulse(r, e.x[i], e.y[i]);
      extra(r, i, amount * Q.white * q.white);
    }
  }
}
export function icicle(r: Battle, i: number) {
  const n = traits(r)?.ice;
  if (!n) return;
  const e = r.state.enemies, x = e.x[i]!, y = e.y[i]!;
  let best = -1;
  for (let j = 0; j < e.count; j++) if (e.hp[j]! > 0 && e.y[j]! > y && Math.abs(e.x[j]! - x) <= Q.column && e.y[j]! < (e.y[best] ?? Infinity)) best = j;
  if (best >= 0) {
    arc(r, x, y, e.x[best]!, e.y[best]!);
    extra(r, best, worth(r, Q.ice * n * due(r, 'ice')));
  }
}
export function missile(r: Battle, i: number, kind: ProjectileKind) {
  const q = traits(r), p = r.state.projectiles;
  if (!q?.giant || p.source[i]! >= WALL || (kind !== 'missile' && kind !== 'queen') || !due(r, 'giant', Q.tenth)) return;
  p.kind[i] = PROJECTILE_KINDS.indexOf('queen');
  p.damage[i]! *= 1 + Q.giant * q.giant;
  pulse(r, p.x[i], p.y[i]);
}
export function dive(r: Battle, i: number, old: number) {
  const p = r.state.projectiles, n = traits(r)?.wind;
  if (n && old && p.target[i] !== old && !p.last[i]) {
    p.last[i] = old;
    p.damage[i]! *= 1 + (n > 1 ? Q.windLegend : Q.wind) * due(r, 'wind');
    pulse(r, p.x[i], p.y[i]);
  }
  return n && p.last[i] ? Q.dive : 1;
}
export function front(r: Battle, i: number, sound: boolean, push: number, width = 0, grow = 0) {
  const q = traits(r), { enemies: e, projectiles: p } = r.state;
  if (!q || p.source[i]) return false;
  if (sound && q.domino && push) r.combat.beforeY.set(e.y);
  if (sound || !q.encore || p.age[i]) return false;
  const id = p.id[i]!, flight = r.combat.progress.blades[id]!;
  if (!p.last[i]) {
    // Match flyFront's growth before checking the edge, including on the first tick.
    const reach = (p.size[i] || width) + grow;
    if (p.y[i]! + p.vy[i]! >= -reach && p.x[i]! + p.vx[i]! >= -reach && p.x[i]! + p.vx[i]! <= FIELD_W + reach) return false;
    p.last[i] = id;
    p.prevX[i] = p.x[i] = Math.max(0, Math.min(FIELD_W, p.x[i]!));
    p.prevY[i] = p.y[i] = 0;
    p.vy[i] = Math.sqrt(p.vx[i]! * p.vx[i]! + p.vy[i]! * p.vy[i]!);
    p.vx[i] = 0;
    p.damage[i]! *= Q.encore * q.encore * due(r, 'encore');
    for (let j = 0; j < e.count; j++) if (flight.hit[e.id[j]!]) flight.hit[e.id[j]!] = false;
    pulse(r, p.x[i], 0);
  }
  p.prevY[i] = p.y[i]!;
  p.y[i]! += p.vy[i]!;
  for (let j = 0; j < e.count; j++) {
    if (!e.hp[j] || e.y[j]! < 0) continue;
    const dx = e.x[j]! - p.x[i]!, dy = e.y[j]! - p.y[i]!, radius = p.size[i]! + radiusOf(e, j);
    if (dx * dx + dy * dy > radius * radius) continue;
    // Most bodies miss. Probe the sparse per-shot hit list only on contact.
    if (flight.hit[e.id[j]!]) continue;
    flight.hit[e.id[j]!] = true;
    extra(r, j, p.damage[i]!);
  }
  if (p.y[i]! > baseLine + p.size[i]!) { delete r.combat.progress.blades[id]; r.removeShot(i); }
  return true;
}
export function collisions(r: Battle, push: number, amount: number) {
  const n = traits(r)?.domino;
  if (!n || !push) return;
  const e = r.state.enemies, prev = r.combat.beforeY;
  for (let i = 0; i < e.count; i++) {
    if (e.y[i]! < 0 || e.y[i]! >= prev[i]! || !e.hp[i]) continue;
    for (let j = 0; j < e.count; j++) {
      if (i === j || !e.hp[j] || e.y[j]! < 0 || prev[j]! > prev[i]!) continue;
      if (prev[j] === prev[i] && e.y[j]! < prev[j]! && j < i) continue;
      const dx = e.x[i]! - e.x[j]!, dy = Math.max(0, e.y[i]! - prev[j]!), reach = radiusOf(e, i) + radiusOf(e, j);
      if (dx * dx + dy * dy > reach * reach) continue;
      const hit = amount * Q.domino * n * due(r, 'domino');
      extra(r, i, hit);
      extra(r, j, hit);
      pulse(r, e.x[j], e.y[j]);
      break;
    }
  }
}

export function powerQuirk(r: Battle, x: number, y: number, perfect: boolean) {
  const q = traits(r);
  if (!q) return;
  const c = r.combat.progress.clocks, s = r.state;
  if (q.ball && due(r, 'ball', Q.third)) {
    const p = s.projectiles, i = p.count;
    if (i < p.capacity) {
      launch(r, 0, 'rocket', -1, worth(r, Q.ball * q.ball), 1, gun.x, gun.y, true, 1, x - gun.x, y - gun.y);
      p.aimX[i] = x;
      p.aimY[i] = y;
    } else area(r, x, y, Q.radius, worth(r, Q.ball * q.ball));
  }
  if (q.trail) {
    c.tx = x; c.ty = y; c.trailEnd = s.tick + Q.burn;
    c.flame = worth(r, Q.trail * q.trail * due(r, 'trail'));
  }
  if (q.spare && perfect && s.projectiles.count < s.projectiles.capacity) {
    launch(r, 0, 'blade', -1, worth(r, Q.spare * q.spare * due(r, 'spare')), 1, gun.x, gun.y, true, 1, x - gun.x, y - gun.y || -1);
  }
  if (q.wing) salvo(r, Q.missiles * due(r, 'wing'), worth(r, Q.wing * q.wing));
  if (q.mist) {
    c.mx = x; c.my = y; c.mistEnd = s.tick + Q.mist * q.mist * due(r, 'mist');
    pulse(r, x, y, 'cyan', Q.mistRadius);
  }
  if (q.signal) c.signalLeft = (c.signalLeft ?? 0) + q.signal * due(r, 'signal');
  if (q.bounce) {
    const dx = x - gun.x, dy = y - gun.y || -1, d = edge(dx, dy);
    line(r, gun.x + dx * d, gun.y + dy * d, x, y, worth(r, Q.bounce * q.bounce * due(r, 'bounce')));
  }
}
export function cannonball(r: Battle, x: number, y: number, amount: number) {
  area(r, x, y, Q.radius, amount);
}
export function markHit(r: Battle) {
  // Auto and taps share a single visible target. Only one Bullseye repair.
  const button = r.state.boss?.attack?.tap;
  if (button && traits(r)?.mark) {
    if (button.repaired) return;
    button.repaired = true;
  }
  const n = traits(r)?.mark;
  if (n) repair(r, Q.repair * n * due(r, 'mark'));
}
/** Counts before the shield, so that a shield lasts longer too. */
export const hardened = (r: Battle, amount: number) => r.state.tick < r.combat.progress.clocks.hardUntil! ? amount * (1 - Q.hard) : amount;
export function protect(r: Battle, amount: number, x: number) {
  const q = traits(r), c = r.combat.progress.clocks, s = r.state;
  if (!q || amount <= 0) return amount;
  if (q.trick) {
    if (c.trickWave !== s.wave) { c.trickWave = s.wave; c.tricks = q.trick * due(r, 'trick'); }
    if (c.tricks) { c.tricks--; pulse(r, x, baseLine); return 0; }
  }
  return amount;
}
export function cityHit(r: Battle) {
  const q = traits(r), c = r.combat.progress.clocks, s = r.state;
  if (!q) return;
  if (q.noon) c.hurt = s.tick;
  if (q.wide) { c.wideLeft = q.wide * due(r, 'wide'); pulse(r); }
  if (q.sting) salvo(r, Q.counter * due(r, 'sting'), worth(r, Q.sting * q.sting));
  if (q.winter && c.winterWave !== s.wave) {
    c.winterWave = s.wave;
    const e = s.enemies, time = Q.winter * q.winter * due(r, 'winter');
    for (let i = 0; i < e.count; i++) if (e.y[i]! >= baseLine - Q.low) freeze(r, 0, i, time);
    pulse(r, gun.x, baseLine, 'cyan');
  }
}
export function repaired(r: Battle, before: number) {
  const n = traits(r)?.oil;
  if (n && r.state.hp > before) {
    r.combat.progress.clocks.oiled = r.state.tick + Q.oil * due(r, 'oil');
    pulse(r);
  }
}
export function wallRate(r: Battle) {
  return r.combat.progress.clocks.oiled! > r.state.tick ? 1 + Q.oilRate * traits(r)!.oil! : 1;
}
export function skillQuirk(r: Battle, x: number, y: number) {
  const q = traits(r);
  if (!q) return;
  const c = r.combat.progress.clocks, s = r.state;
  if (q.last) { c.lastCount = (c.lastCount ?? 0) + due(r, 'last'); c.lx = x; c.ly = y; }
  if (q.hole) {
    if (s.tick < c.holeEnd!) area(r, c.hx!, c.hy!, Q.holeRadius, c.burst!);
    c.hx = x; c.hy = y; c.holeEnd = s.tick + COMBAT.pullTicks;
    c.burst = worth(r, Q.hole * q.hole * due(r, 'hole'));
    pulse(r, x, y, 'magenta', Q.holeRadius);
  }
  if (q.worker) {
    const p = s.projectiles, start = p.count;
    salvo(r, Math.min(due(r, 'worker'), p.capacity - start), worth(r, Q.worker * q.worker), true, TUNING.waveTicks);
    for (let i = start; i < p.count; i++) p.last[i] = s.wave;
    pulse(r);
  }
  if (q.slow) { c.slowEnd = s.tick + Q.slow * q.slow * due(r, 'slow'); pulse(r, x, y, 'cyan'); }
  if (q.steel) { c.hardUntil = s.tick + Q.steel * q.steel * due(r, 'steel'); pulse(r); }
}
export function skillRate(r: Battle) {
  const q = traits(r), c = r.combat.progress.clocks, s = r.state;
  if (!q) return 1;
  let rate = 1;
  if (q.boss && s.boss) rate += Q.boss * q.boss * due(r, 'boss');
  if (q.hold) {
    const e = s.enemies;
    let held = 0;
    for (let i = 0; i < e.count; i++) if (e.lit[i] && e.hp[i]! > 0) {
      if (!held || e.id[i] === c.held) held = e.id[i]!;
    }
    if (held !== c.held || c.heldSince === undefined || c.heldTick! < s.tick - 1) c.heldSince = s.tick;
    c.held = held;
    c.heldTick = s.tick;
    if (held && s.tick - c.heldSince + 1 >= Q.holdTicks) rate += Q.hold * q.hold * due(r, 'hold');
  }
  if (rate > 1 && !(s.tick % Q.slow)) pulse(r);
  return rate;
}
export function finishSkill(r: Battle) {
  const c = r.combat.progress.clocks;
  if (!c.lastCount || r.state.skill?.active || r.combat.progress.salvos.length) return;
  r.grid.rebuild();
  area(r, c.lx!, c.ly!, Q.radius, worth(r, Q.last * traits(r)!.last! * c.lastCount));
  c.lastCount = 0;
}
export function openingRate(r: Battle) {
  const n = traits(r)?.start;
  return n && r.state.waveTick < Q.start ? 1 + n * Q.haste * due(r, 'start') : 1;
}
export function opposite(r: Battle, amount: number, dx: number, dy: number) {
  const n = traits(r)?.mirror;
  if (!n || !due(r, 'mirror', Q.double)) return;
  const distance = edge(-dx, dy || -1);
  line(r, gun.x, gun.y, gun.x - dx * distance, gun.y + (dy || -1) * distance, amount * Q.mirror * n);
}
function castle(r: Battle) {
  const e = r.state.enemies, used = r.selected;
  used.fill(0, 0, e.count);
  for (let k = 0; k < Q.shells; k++) {
    let best = -1, count = 0, repeat = -1;
    for (let i = 0; i < e.count; i++) {
      if (e.y[i]! < 0 || !e.hp[i]) continue;
      if (used[i]) { if (repeat < 0) repeat = i; continue; }
      const near = r.grid.circle(e.x[i]!, e.y[i]!, Q.shellRadius);
      if (best < 0 || near > count) { count = near; best = i; }
    }
    if (best < 0) best = repeat;
    if (best < 0) break;
    const x = e.x[best]!, y = e.y[best]!, share = used[best] ? Q.repeatShell : 1;
    used[best] = 1;
    arc(r, x, 0, x, y, 'yellow');
    area(r, x, y, Q.shellRadius, worth(r, Q.shell * share));
  }
}
function toolbox(r: Battle, i: number, level: number) {
  const e = r.state.enemies;
  let seconds = Q.box / TICKS_PER_SECOND * Q.soloToolbox / (traits(r)?.odd ? Q.odd : 1);
  for (let j = 0; j < e.count; j++) {
    if (j !== i && e.y[j]! >= 0 && e.hp[j]! > 0) { seconds = Q.hammer * level; break; }
  }
  arc(r, e.x[i]!, 0, e.x[i]!, e.y[i]!, 'yellow');
  extra(r, i, worth(r, seconds));
}
function order(r: Battle, best: number) {
  const { projectiles: p, enemies: e } = r.state;
  for (let j = 0; j < p.count; j++) {
    if (p.source[j]! >= WALL) continue;
    const kind = PROJECTILE_KINDS[p.kind[j]!];
    if (kind !== 'drone' && kind !== 'missile' && kind !== 'queen' && kind !== 'mini-missile') continue;
    p.target[j] = e.id[best]!;
    p.targetSlot[j] = best;
    // Drones reset after impact. Missiles share a single boost with Second Wind.
    // Their size flag belongs to the last firework in the volley.
    if (kind === 'drone') {
      p.age[j] = 0;
      if (!p.size[j]) { p.damage[j]! *= Q.queen; p.size[j] = 1; }
    } else {
      if (!p.last[j]) p.damage[j]! *= Q.queen;
      p.last[j] = e.id[best]!;
    }
    const dx = e.x[best]! - p.x[j]!, dy = e.y[best]! - p.y[j]!, d = Math.max(1, Math.sqrt(dx * dx + dy * dy));
    p.vx[j] = dx * COMBAT.droneSpeed * Q.dive / d;
    p.vy[j] = dy * COMBAT.droneSpeed * Q.dive / d;
  }
  pulse(r, e.x[best], e.y[best]);
}
// Rational parametrisation of a circle, one half at a time.
function moon(r: Battle) {
  const { tick } = r.state, half = Q.moon / 2, sign = tick % Q.moon < half ? 1 : -1;
  const t = 2 * (tick % half) / half - 1, scale = sign / (1 + t * t);
  const x = gun.x + Q.orbit * 2 * t * scale, y = baseLine - Q.altitude + Q.altitude * (1 - t * t) * scale;
  if (!(tick % COMBAT.beamPeriod)) pulse(r, x, y, 'cyan');
  const n = r.grid.circle(x, y, Q.moonSize);
  for (let j = 0; j < n; j++) {
    const i = r.grid.matches[j]!;
    if (isBoss(r, i)) continue;
    lift(r, i, Q.knock);
    extra(r, i, worth(r, Q.moonHit));
  }
  if (n) r.grid.rebuild();
}
export function tickQuirks(r: Battle) {
  const q = traits(r);
  if (!q) return;
  const { tick, waveTick, enemies: e } = r.state, { clocks: c, lines } = r.combat.progress;
  while (lines && lines.first !== lines.next && lines.at[lines.first]! <= tick) {
    const j = lines.first;
    lines.first = (j + 1) % lines.at.length;
    line(r, gun.x, gun.y, lines.x[j]!, lines.y[j]!, lines.hit[j]!);
  }
  if (tick < c.trailEnd! && !(tick % COMBAT.beamPeriod)) line(r, gun.x, gun.y, c.tx!, c.ty!, c.flame!);
  if (q.nurse && due(r, 'nurse', Q.nurse)) {
    arc(r, gun.x, gun.y, gun.x, baseLine);
    repair(r, q.nurse);
  }
  const puff = q.puff && due(r, 'puff', Q.puff);
  const float = q.float && due(r, 'float', Q.drop);
  const zero = q.zero && waveTick < Q.zero;
  if (q.start && !waveTick) pulse(r);
  if (zero && !waveTick) pulse(r, gun.x, gun.y, 'cyan');
  if (puff || float) pulse(r, gun.x, baseLine - Q.low);
  if (q.hot || puff || float || zero || tick < c.slowEnd!) {
    for (let i = 0; i < e.count; i++) {
      if (e.y[i]! < 0 || !e.hp[i]) continue;
      if (zero && !isBoss(r, i)) {
        if (e.frozenUntil[i]! <= tick) extra(r, i, worth(r, Q.frostHit));
        freeze(r, 0, i, Q.zero - waveTick);
      }
      if (tick < c.slowEnd!) refreshSlow(r, i);
      if (e.y[i]! < baseLine - Q.low) continue;
      if (q.hot && !alight(r, i)) burn(r, i, worth(r, Q.hot * q.hot * due(r, 'hot')));
      if (puff) lift(r, i, Q.lift * q.puff!);
      if (float) freeze(r, 0, i, Q.float * q.float!);
    }
    if (puff) r.grid.rebuild();
  }
  if (tick < c.mistEnd!) {
    const n = r.grid.circle(c.mx!, c.my!, Q.mistRadius);
    for (let j = 0; j < n; j++) {
      const i = r.grid.matches[j]!;
      if (!(tick % COMBAT.beamPeriod)) extra(r, i, worth(r, Q.mistHit));
      freeze(r, 0, i, c.mistEnd! - tick);
    }
  }
  if (tick < c.holeEnd!) {
    const x = c.hx!, y = c.hy!, n = r.grid.circle(x, y, Q.holeRadius);
    for (let j = 0; j < n; j++) {
      const i = r.grid.matches[j]!;
      if (isBoss(r, i)) continue;
      e.x[i]! += Math.min(Q.pull, Math.max(-Q.pull, x - e.x[i]!));
      if (e.y[i]! > y) lift(r, i, Math.min(Q.pull, e.y[i]! - y));
    }
    if (n) r.grid.rebuild();
    if (tick + 1 === c.holeEnd) {
      c.holeEnd = 0;
      area(r, x, y, Q.holeRadius, c.burst!);
    }
  }
  if (c.passes && tick >= c.nextPass!) curtain(r);
  if (q.castle && attackTarget(r, 'castle') >= 0) castle(r);
  if (q.moon) moon(r);
  if (q.drop) {
    const i = attackTarget(r, 'drop');
    if (i >= 0) line(r, e.x[i]!, 0, e.x[i]!, e.y[i]!, worth(r, Q.shard * q.drop));
  }
  if (q.box) {
    const i = attackTarget(r, 'box');
    if (i >= 0) toolbox(r, i, q.box);
  }
  if (q.comet) {
    const i = attackTarget(r, 'comet');
    if (i >= 0) line(r, 0, e.y[i]!, FIELD_W, e.y[i]!, worth(r, Q.star * q.comet));
  }
  if (q.order) {
    const best = attackTarget(r, 'order');
    if (best >= 0) order(r, best);
  }
}
