import { FIELD_H, FIELD_W, type HookId, type Marvel } from '../../contracts';
import { COMBAT, SHAPES, TUNING } from '../../data';
import type { Battle } from '../core/battle';
import { crowd } from './crowd';
import { damage, splash } from './damage';
import { gripOn, tooHeavy } from '../foes/fall';
import { jump } from './fusions';
import { ignite } from './ground';
import { launch } from './launch';
import { worth } from './power';
import { isBoss, type Stats } from './state';
import { chill, refreshSlow } from './statuses';
import { radiusOf, seekers, target } from './targeting';

/** A marvel while it works. `hit` remembers machines it must not hit twice, `follow` the one it stays with. */
export type LiveMarvel = { -readonly [K in keyof Marvel]: Marvel[K] } & { hit?: Record<number, boolean>; follow?: number; storm?: { slot: number; amount: number; every: number } };
type Params = Readonly<Record<string, number>>;

const { gun } = TUNING;
const power = (run: Battle, hook: HookId): Params | undefined => run.build.hooks.get(hook)?.params;

function show(run: Battle, kind: Marvel['kind'], x: number, y: number, size: number, left: number, n = 1, dx = 0, dy = -1): LiveMarvel {
  const { marvels } = run.combat.progress, m: LiveMarvel = { id: run.nextId++, kind, x, y, dx, dy, size, n, age: 0, left };
  marvels.push(m);
  run.state.marvels = marvels;
  return m;
}
/** A stationary electrical orb. Keep its pulses independent of legendary orbs. */
export function storm(run: Battle, slot: number, x: number, y: number, amount: number, stats: Stats) {
  const { marvels } = run.combat.progress;
  const clouds = marvels.filter(m => m.storm);
  if (clouds.length >= stats.stormLimit!) marvels.splice(marvels.indexOf(clouds[0]!), 1);
  const cloud = show(run, 'orb', x, Math.max(0, y - stats.stormHeight!), stats.stormRange!, stats.stormTicks!);
  cloud.storm = { slot, amount: amount * stats.stormShare!, every: stats.stormEvery! };
}

const alive = (run: Battle, kind: Marvel['kind']) => run.combat.progress.marvels.filter(m => m.kind === kind && m.left > 0);

/** Stops a machine for this tick. The next tick lets go of it first, wherever it is by then, so nothing stays stopped once a power is over. */
function hold(run: Battle, i: number) {
  const { enemies: e } = run.state;
  e.slow[i] = 0;
  run.combat.progress.stopped.push(e.id[i]!);
}
function letGo(run: Battle) {
  const { enemies: e } = run.state, { progress } = run.combat;
  if (!progress.stopped.length) return;
  const stopped = new Set(progress.stopped);
  progress.stopped = [];
  for (let i = 0; i < e.count; i++) if (stopped.has(e.id[i]!)) refreshSlow(run, i);
}

/** True once every `every` ticks, as long as there is something to hit. */
function due(run: Battle, id: HookId, every: number) {
  const { clocks } = run.combat.progress, passed = clocks[id] = (clocks[id] ?? every / 2) + 1;
  if (passed < every || target(run, seekers) < 0) return false;
  clocks[id] = 0;
  return true;
}

/** Hits everything a line of this width touches. */
function along(run: Battle, x0: number, y0: number, x1: number, y1: number, width: number, amount: number) {
  const { enemies: e } = run.state, dx = x1 - x0, dy = y1 - y0, length = dx * dx + dy * dy || 1;
  for (let i = 0; i < e.count; i++) {
    if (e.hp[i]! <= 0 || e.y[i]! < 0) continue;
    const ox = e.x[i]! - x0, oy = e.y[i]! - y0, at = Math.max(0, Math.min(1, (ox * dx + oy * dy) / length));
    const rx = ox - at * dx, ry = oy - at * dy, radius = radiusOf(e, i) + width;
    if (rx * rx + ry * ry <= radius * radius) damage(run, 0, i, amount, true);
  }
}

/** The first arm turned on to each of `n` arms. */
function arms(m: Marvel, visit: (dx: number, dy: number) => void) {
  const [c, s] = SHAPES.part[m.n]!;
  let dx = m.dx, dy = m.dy;
  for (let k = 0; k < m.n; k++) {
    visit(dx, dy);
    [dx, dy] = [dx * c - dy * s, dx * s + dy * c];
  }
}
function turn(m: LiveMarvel, [c, s]: readonly [number, number]) {
  const dx = m.dx * c - m.dy * s, dy = m.dx * s + m.dy * c, length = Math.sqrt(dx * dx + dy * dy);
  m.dx = dx / length;
  m.dy = dy / length;
}

/** Stays with the machine it was made for, and waits where that one ended. */
function stay(run: Battle, m: LiveMarvel) {
  const { enemies: e } = run.state, i = m.follow ? e.id.subarray(0, e.count).indexOf(m.follow) : -1;
  if (i < 0) return;
  m.x += (e.x[i]! - m.x) * 0.12;
  m.y += (e.y[i]! - m.y) * 0.12;
}

/** Where a rocket or a burning rock has burst. */
export function crater(run: Battle, x: number, y: number) {
  const p = power(run, 'legend-geyser');
  // Every crater finishes its eruptions. While there are enough of them, a new one stays quiet.
  if (!p || alive(run, 'geyser').length >= p.most!) return;
  show(run, 'geyser', x, y, p.radius! * run.build.stats['splash-radius'], p.bursts! * p.every!);
}

/** A rock breaks into smaller ones that fan out. Each piece has hit what the rock has hit. */
export function breakRock(run: Battle, i: number, width: number) {
  const p = power(run, 'legend-split'), { projectiles: s } = run.state, { blades } = run.combat.progress;
  if (!p || s.count > s.capacity - 8) return;
  const flight = blades[s.id[i]!]!, broken = flight.broken ?? 0;
  if (broken >= p.breaks! || Object.keys(blades).length > p.most!) return;
  flight.broken = broken + 1;
  s.damage[i]! *= 1 - p.share! / 2;
  s.size[i] = width * p.size!;
  const vx = s.vx[i]!, vy = s.vy[i]!, amount = s.damage[i]! * p.share! * 2;
  for (let k = 1; k < p.pieces!; k++) {
    const side = k % 2 ? p.fan! : -p.fan!, x = vx - vy * side, before = s.count;
    // Always clearly upward, as when it was thrown.
    const y = Math.min(vy + vx * side, -COMBAT.boulderClimb * Math.abs(x));
    launch(run, s.source[i]!, 'boulder', -1, amount, s.rank[i]!, s.x[i]!, s.y[i]!, false, 1, x, y, true);
    if (s.count === before) return;
    s.size[before] = s.size[i]!;
    Object.assign(blades[s.id[before]!]!, { broken: flight.broken, age: 1, hit: { ...flight.hit } });
  }
}

/** A saw that is back is thrown again, larger. Says whether it was. */
export function anotherRound(run: Battle, i: number, width: number): boolean {
  const p = power(run, 'legend-dipper'), { projectiles: s, enemies: e } = run.state, flight = run.combat.progress.blades[s.id[i]!]!;
  const round = flight.broken ?? 0, at = p && round < p.rounds! ? crowd(run, 110).i : -1;
  if (!p || at < 0) return false;
  if (!round) s.damage[i]! *= p.share!;
  const dx = e.x[at]! - gun.x, dy = Math.min(-1, e.y[at]! - gun.y), length = Math.sqrt(dx * dx + dy * dy), far = Math.sqrt(flight.dx * flight.dx + flight.dy * flight.dy);
  s.size[i] = width * p.grow!;
  Object.assign(flight, { broken: round + 1, age: 0, hit: {}, dx: dx / length * far, dy: dy / length * far });
  return true;
}

/** The Vanishing Act sends survivors back to the top. */
export function vanish(run: Battle, x: number, y: number, radius: number) {
  const p = power(run, 'legend-vanish');
  if (!p) return;
  const { enemies: e } = run.state, { vanished } = run.combat.progress;
  let moved = 0;
  for (let i = 0; i < e.count && moved < p.most!; i++) {
    const dx = e.x[i]! - x, dy = e.y[i]! - y, id = e.id[i]!;
    if (e.hp[i]! <= 0 || e.y[i]! < p.y! * 4 || isBoss(run, i) || tooHeavy(run, i) || vanished.has(id) || dx * dx + dy * dy > radius * radius) continue;
    vanished.add(id);
    if (!moved) show(run, 'portal', x, y, radius, 30);
    moved++;
    if (p.hurt) damage(run, 0, i, e.maxHp[i]! * p.hurt, true, undefined, true);
    if (e.hp[i]! <= 0) continue;
    e.y[i] = e.prevY[i] = p.y!;
    show(run, 'portal', e.x[i]!, p.y!, 34, 40);
  }
  if (moved) run.grid.rebuild();
}

/** Where the last missile of a salvo has burst. */
export function finale(run: Battle, x: number, y: number) {
  const p = power(run, 'legend-finale');
  if (p) show(run, 'finale', x, y, p.reach! * p.rings!, p.rings! * p.sparks! * p.wait!, p.rings);
}

/** The last ring of a shot meets its first machine. Says whether it stays there. */
export function crown(run: Battle, x: number, y: number, size: number): boolean {
  const p = power(run, 'legend-crown');
  if (!p || alive(run, 'crown').length >= p.most!) return false;
  show(run, 'crown', x, y, Math.max(p.size!, size), p.ticks!);
  return true;
}

/** Another blast of the horn. */
export function blastOff(run: Battle) {
  const p = power(run, 'legend-dance'), { clocks } = run.combat.progress;
  if (!p) return;
  clocks['legend-dance'] = (clocks['legend-dance'] ?? 0) + 1;
  if (clocks['legend-dance'] < p.every!) return;
  clocks['legend-dance'] = 0;
  const [now] = alive(run, 'dance');
  if (now) now.left = p.ticks!; else show(run, 'dance', FIELD_W / 2, FIELD_H / 2, FIELD_W, p.ticks!);
}

/** One tick of everything on the field. */
const works: Readonly<Record<Marvel['kind'], (run: Battle, m: LiveMarvel) => void>> = {
  geyser(run, m) {
    const p = power(run, 'legend-geyser')!;
    if (m.age % p.every! === 0) splash(run, 0, m.x, m.y, m.size, worth(run, p.seconds!), 'red');
  },
  star(run, m) {
    const p = power(run, 'legend-star')!, points = m.n === 8 ? SHAPES.star8 : SHAPES.star5, k = m.age / p.line! - 1;
    if (Number.isInteger(k) && k < m.n) {
      const [ax, ay] = points[k]!, [bx, by] = points[(k + 1) % m.n]!;
      along(run, m.x + ax * m.size, m.y + ay * m.size, m.x + bx * m.size, m.y + by * m.size, p.width!, worth(run, p.seconds!));
    }
    if (k === m.n && p.flash) splash(run, 0, m.x, m.y, m.size, worth(run, p.flash), 'red');
  },
  bird(run, m) {
    const p = power(run, 'legend-bird')!, { enemies: e } = run.state;
    m.x += m.dx * p.speed!;
    m.y += m.dy * p.speed!;
    for (let i = 0; i < e.count; i++) {
      const dx = e.x[i]! - m.x, dy = e.y[i]! - m.y, reach = radiusOf(e, i) + m.size;
      if (e.hp[i]! <= 0 || e.y[i]! < 0 || m.hit![e.id[i]!] || dx * dx + dy * dy > reach * reach) continue;
      m.hit![e.id[i]!] = true;
      damage(run, 0, i, worth(run, p.seconds!), true);
    }
    if (m.age % p.drop! === 0 && m.x > 0 && m.x < FIELD_W) ignite(run, 0, m.x, m.y, p.fireRadius!, worth(run, p.fire!), p.fireTicks!);
  },
  carousel(run, m) {
    const p = power(run, 'legend-carousel')!, { enemies: e } = run.state;
    stay(run, m);
    turn(m, SHAPES.carousel);
    if (m.age % p.pulse!) return;
    const amount = worth(run, p.seconds!);
    for (let n = run.grid.circle(m.x, m.y, m.size + p.width!) - 1; n >= 0; n--) if (e.hp[run.grid.matches[n]!]! > 0) damage(run, 0, run.grid.matches[n]!, amount, true);
  },
  portal() { /* Only to be seen. */ },
  finale(run, m) {
    const p = power(run, 'legend-finale')!, k = m.age / p.wait! - 1;
    if (!Number.isInteger(k)) return;
    // Round and round, the second ring farther out.
    const ring = 1 + Math.floor(k / p.sparks!), [x, y] = SHAPES.star8[k * 3 % 8]!;
    splash(run, 0, m.x + x * p.reach! * ring, m.y + y * p.reach! * ring, p.radius!, worth(run, p.seconds!), 'green');
  },
  orb(run, m) {
    if (m.storm) {
      const { slot, amount, every } = m.storm;
      if (m.age % every === 0) jump(run, slot, m.x, m.y, -1, amount, 1, m.size, 'green');
      return;
    }
    const p = power(run, 'legend-orb')!;
    stay(run, m);
    if (m.age % p.pulse! === 0) jump(run, 0, m.x, m.y, -1, worth(run, p.seconds!), p.jumps!, m.size, 'green');
  },
  mirror(run, m) {
    const p = power(run, 'legend-mirror')!;
    turn(m, SHAPES.mirror);
    if (m.age % p.pulse!) return;
    const amount = worth(run, p.seconds!);
    arms(m, (dx, dy) => along(run, m.x, m.y, m.x + dx * m.size, m.y + dy * m.size, p.width!, amount));
  },
  palace(run, m) {
    const p = power(run, 'legend-palace')!, { enemies: e } = run.state;
    for (let i = 0; i < e.count; i++) {
      const edge = m.y - radiusOf(e, i);
      // What has passed already goes on. What comes now stands in front of it.
      if (e.hp[i]! <= 0 || isBoss(run, i) || e.y[i]! < edge - 3 || e.prevY[i]! > edge + 3) continue;
      e.y[i] = Math.min(e.y[i]!, edge);
      hold(run, i);
      if (m.age % 30 === 0) chill(run, 0, i, { slow: 0.5, slowTicks: 60 });
    }
    if (m.left === 1 && p.splinters) for (let k = 0; k < p.splinters; k++) {
      const x = (k + 0.5) * FIELD_W / p.splinters;
      splash(run, 0, x, m.y - p.above! / 2, p.above!, worth(run, p.seconds!), 'blue');
    }
  },
  train(run, m) {
    const p = power(run, 'legend-train')!, { projectiles: s } = run.state;
    m.x += m.dx * p.speed!;
    for (let k = 0; k < m.n; k++) {
      const x = m.x - m.dx * p.gap! * k, i = (m.age + k * 7) % p.reload! ? -1 : target(run, seekers);
      if (i < 0 || x < 0 || x > FIELD_W || s.count > s.capacity - 8) continue;
      launch(run, 0, 'mini-missile', i, worth(run, p.seconds!), 1, x, m.y - 18, true);
    }
  },
  crown(run, m) {
    const p = power(run, 'legend-crown')!;
    if (m.age % p.pulse! === 0) splash(run, 0, m.x, m.y, m.size, worth(run, p.seconds!), 'green', -1, true);
  },
  dance(run, m) {
    const p = power(run, 'legend-dance')!, { enemies: e } = run.state, step = (Math.floor(m.age / p.beat!) % 2 ? -1 : 1) * p.sway!, bump = m.age % (2 * p.beat!) === 0;
    for (let i = 0; i < e.count; i++) {
      if (e.hp[i]! <= 0 || e.y[i]! < 0 || isBoss(run, i)) continue;
      // They get used to it, as to cold.
      if (gripOn(run, i) > 0) hold(run, i);
      // Neighbours move against each other, so crowds bump.
      const x = e.x[i]! + (e.id[i]! % 2 ? step : -step), radius = radiusOf(e, i);
      e.x[i] = Math.max(radius, Math.min(FIELD_W - radius, x));
    }
    // Only once everybody has moved, so it does not matter who comes first.
    run.grid.rebuild();
    if (!bump) return;
    const bumped: number[] = [];
    for (let i = 0; i < e.count; i++) if (e.hp[i]! > 0 && e.y[i]! >= 0 && !isBoss(run, i) && run.grid.circle(e.x[i]!, e.y[i]!, p.reach!) > 1) bumped.push(i);
    for (const i of bumped) damage(run, 0, i, worth(run, p.seconds!), true);
  },
};

export function legends(run: Battle) {
  const { hooks } = run.build, { progress } = run.combat, { enemies: e } = run.state, { marvels } = progress;
  if (!marvels.length && !hooks.size) return;
  letGo(run);
  const star = power(run, 'legend-star');
  if (star && due(run, 'legend-star', star.every!)) {
    const { i } = crowd(run, star.radius!), size = star.radius!;
    if (i >= 0) show(run, 'star', Math.max(size, Math.min(FIELD_W - size, e.x[i]!)), Math.max(size, e.y[i]!), size, (star.points! + 1) * star.line! + 24, star.points);
  }
  const bird = power(run, 'legend-bird');
  if (bird && due(run, 'legend-bird', bird.every!)) for (let k = 0; k < bird.birds!; k++) {
    const { i } = crowd(run, 90);
    if (i < 0) break;
    // Up from a lower corner, through the thickest crowd and out on the other side.
    const from = k ? FIELD_W + 40 : -40, dx = e.x[i]! - from, dy = e.y[i]! - TUNING.baseLine, length = Math.sqrt(dx * dx + dy * dy);
    show(run, 'bird', from, TUNING.baseLine, bird.radius!, 400, 1, dx / length, dy / length).hit = {};
  }
  const carousel = power(run, 'legend-carousel');
  if (carousel && due(run, 'legend-carousel', carousel.every!)) {
    const { i } = crowd(run, carousel.radius!);
    if (i >= 0) show(run, 'carousel', e.x[i]!, e.y[i]!, carousel.radius!, carousel.ticks!, carousel.blades).follow = e.id[i]!;
  }
  const orb = power(run, 'legend-orb');
  if (orb && due(run, 'legend-orb', orb.every!)) for (let k = 0; k < orb.orbs!; k++) {
    const i = k ? target(run, seekers) : crowd(run, 110).i;
    if (i >= 0) show(run, 'orb', e.x[i]! + k * 60, e.y[i]!, orb.range!, orb.strikes! * orb.pulse!).follow = e.id[i]!;
  }
  const mirror = power(run, 'legend-mirror');
  if (mirror && due(run, 'legend-mirror', mirror.every!)) show(run, 'mirror', FIELD_W / 2, mirror.y!, mirror.reach!, mirror.ticks!, mirror.beams);
  const palace = power(run, 'legend-palace');
  if (palace && due(run, 'legend-palace', palace.every!)) show(run, 'palace', FIELD_W / 2, palace.y!, palace.above!, palace.ticks!);
  const train = power(run, 'legend-train');
  if (train && due(run, 'legend-train', train.every!)) {
    const long = train.wagons! * train.gap!;
    show(run, 'train', -20, TUNING.baseLine - 12, train.gap!, Math.ceil((FIELD_W + long + 40) / train.speed!), train.wagons, 1, 0);
  }
  if (!marvels.length) return;
  // Machines may have moved since the last look.
  run.grid.rebuild();
  for (const m of marvels) {
    if (m.left <= 0) continue;
    m.age++;
    works[m.kind](run, m);
    m.left--;
    if (m.kind === 'bird' && (m.y < -80 || m.x < -80 || m.x > FIELD_W + 80)) m.left = 0;
  }
  if (marvels.some(m => m.left <= 0)) progress.marvels = marvels.filter(m => m.left > 0);
  run.state.marvels = progress.marvels;
}
