// ?scene=play&gun=isla-2&tier=9 or ?scene=ladder&gun=rook-1 (also accepts items=r8&build=1)
// The private test page behind dev-render.html. Not part of the game.
// ?scene=NAME &speed=1|2|4 &hide=1 &freeze=SECONDS (holds the picture there) &items=r3 &partner=rook:2 &look=night|dusk|ice|furnace|void &effects=0.3
// &aim=DEGREES from straight up &main=popgun|lance-laser|rail-driver|seeker-missiles
// NAME: play fall landing burst volley beam elite crowd stress fusion won lost kinds foes tethers
//       foes&kinds=drummer,shutter  weapon&w=scorch-jet|rail-driver|arc-coil|gravity-charge|shield-pylon|siege-rocket  ground drones bolts wild core arrive
//       boss&boss=rivetmaw&attack=clamp&half=1|2&hp=0.8&wind=0.6&lit=0.5&real=0&mini   strike|stopped (&boss &attack &half)  enter second death stun
//       boss&spots=1&combo=7&last=1&gesture=slide|hold|order   lost&boss=rivetmaw   leave
//       boss&trait=shell|plates|countdown|adapt|blink|descend|helpers|brood|engine|orbit (&main=weapon for adapt)
//       road&road=quiet|storm (or another RoadId). Add &calm to preview reduced motion.
//       skill&skill=eclipse
//       swarm&count=2..12 (freeze=0.8), ricochet, boost&boost=overdrive|ricochet|freeze|rain (catch at 1s), sizes
// &turrets=missile-rack:20,cold-lamp:5 puts guns on the wall, from the left. In play they shoot.  &main=buzz-blade&blades=2&width=60 throws saws in play
import type { EnemyId, EnemyPool, Marvel, ProjectileKind, ProjectilePool, RunConfig, Sim, SimEvent, SimState, SkillId, Speed, TurretId, WeaponId } from '../../contracts';
import { BOOST_IDS, GROUND_KINDS, PROJECTILE_KINDS } from '../../contracts/sim';
import { BOSS, restingBoss, restingTrait } from '../../data/bosses';
import { ENEMIES } from '../../data/enemies';
import { powersOf, SET_DEFS, TIER_NAMES } from '../../data/items';
import { ROADS } from '../../data/roads';
import { COMBAT } from '../../data/weapons';
import { TUNING } from '../../data/tuning';
import { TURRET, TURRETS } from '../../data/turrets';
import { createFakeSim } from '../../dev/fakeSim';
import { createSim } from '../../sim';
import { boostPill } from '../../ui/game/hud';
import { FixedClock } from '../clock';
import { bossDefs } from './bosses';
import { SHAPES } from './drawEnemies';
import { createGameView, setViewSettings } from './index';
import { ITEM_TIERS } from '../../contracts/ids';
import { finishSample, previewLoadout, previewMain, previewOutfit } from './preview';
import { weaponNumber } from './shots';

const query = new URLSearchParams(location.search), scene = query.get('scene') ?? 'play', num = (key: string, or: number) => Number(query.get(key) ?? or);
const pick = query.get('gun')?.split('-'), family = SET_DEFS.find(s => s.id === pick?.[0]);
if (family) {
  const tier = ITEM_TIERS.find(t => t === num('tier', 0) || TIER_NAMES[t - 1] === query.get('tier')) ?? 1;
  query.set('items', family.id[0]! + tier + '00000');
  query.set('build', /^[012]$/.test(pick![1]!) ? pick![1]! : '0');
}
if (scene === 'ladder' && !query.has('items')) query.set('items', 'r1');
const PLAY = ['play', 'fall', 'landing', 'burst', 'volley', 'beam', 'elite', 'crowd', 'stress', 'fusion'];
const count = Math.max(2, Math.min(12, Math.round(num('count', 9)) || 9));
if (scene === 'swarm' && !query.has('items')) query.set('items', 'h' + (count >= 12 ? 7 : count >= 9 ? 6 : Math.min(5, count - 1)));
const outfit = previewOutfit(query), arms = outfit.items.gun, live = scene === 'play' && (!!outfit.partner || !!arms || query.has('solo'));
/** Use the real build steps, including both halves of a special weapon. */
const steps = live && arms && outfit.build !== null ? [SET_DEFS.find(s => s.id === arms.set)!.builds[outfit.build].steps[arms.tier - 1]!.effect, ...powersOf({ set: arms.set, slot: 'gun', build: outfit.build }, arms.tier).map(p => p.effect)] : [];
// scene=play&items=j9: six pieces of one set bring its bonuses too.
const suit = Object.values(outfit.items);
if (live && arms && suit.every(p => p?.set === arms.set)) steps.push(...SET_DEFS.find(s => s.id === arms.set)!.bonuses.map(b => b.effect));
const WEAPON = (query.get('w') ?? 'scorch-jet') as WeaponId, main = (query.get('main') ?? previewMain(outfit)) as WeaponId;
const loadout: WeaponId[] = scene === 'fall' || scene === 'landing' || scene === 'burst' ? [] : scene === 'beam' ? ['lance-laser', 'cryo-beam'] : scene === 'weapon' ? [WEAPON] : scene === 'stress' || scene === 'crowd' ? ['lance-laser', 'seeker-missiles', 'cryo-beam'] : [main];
const ready = previewLoadout(outfit, loadout);
const turrets = (query.get('turrets') ?? '').split(',').filter(Boolean).map((text, pad) => { const [id, level] = text.split(':'); return { turret: id as TurretId, level: Number(level ?? 1), pad }; });
const config: RunConfig = { ...(live && { revision26: true, revision25: true, revision24: true, revision23: true, revision21: true,
  revision20: true, mobileRevision: true, revision18: true, revision17: true }), gunBuild: outfit.build ?? undefined, seed: num('seed', 7), stage: 1, robot: outfit.items.gun?.set ?? 'rusty', ready, loadout, turrets, effects: query.has('width') ? [{ kind: 'weapon', weapon: 'buzz-blade', add: { width: num('width', 48) } }] : steps, endless: false, gunTier: outfit.items.gun?.tier ?? 0, ascension: 0 };

const kindOf = (id: EnemyId) => ENEMIES.findIndex((e) => e.id === id), shotOf = (id: ProjectileKind) => PROJECTILE_KINDS.indexOf(id);

const sim: Sim = live ? createSim(config) : createFakeSim(config), state = sim.state as SimState;
// scene=play&solo=cryo-beam:4: one picked weapon at one level beside the plain gun, in the real battle.
const [soloId, soloRank] = (query.get('solo') ?? '').split(':');
if (soloId) (state.weapons as SimState['weapons'][number][]).push({ weapon: soloId as WeaponId, rank: Number(soloRank ?? 1), cooldown: 0, ramp: 0, targets: [], end: null });
// scene=play&gun=hive-0&tier=9&level=3: the main weapon at this level of the run.
if (live && query.has('level')) state.weapons[0]!.rank = num('level', 1);
const clock = new FixedClock();
clock.speed = num('speed', 1) as Speed;
const { gun } = TUNING;
if (!live) state.turrets = turrets.map((t) => { const { x, y } = TURRET.pads[t.pad]!; return { ...t, x, y, cooldown: 30 + t.pad * 20, cooldownMax: 1, aimX: x, aimY: 0, targets: [] }; });
const E = state.enemies, P = state.projectiles, G = state.ground;
const lean = (num('aim', 0) * Math.PI) / 180;
Object.assign(state.aim, { x: TUNING.gun.x + Math.sin(lean) * 700, y: TUNING.gun.y - Math.cos(lean) * 700 });
// marvel=bird,orb: the pictures of legendary powers side by side, at age= ticks. `n` is how many points, blades, beams or wagons.
const marvels = (query.get('marvel') ?? '').split(',').filter(Boolean) as Marvel['kind'][];
if (marvels.length) state.marvels = marvels.map((kind, i) => ({ id: i + 1, kind, x: 270, y: 200 + i * 260, dx: 0.6, dy: -0.8, n: num('n', 5), age: num('age', 60), left: 60,
  size: { geyser: 78, star: 150, bird: 50, carousel: 72, portal: 80, finale: 74, orb: 210, mirror: 220, palace: 70, train: 62, crown: 84, dance: 540 }[kind] }));
let nextId = 500_000, paused = false;
const rnd = Math.random;

const put = (pool: EnemyPool | ProjectilePool, kind: number, x: number, y: number) => {
  const i = pool.count++;
  pool.id[i] = nextId++; pool.kind[i] = kind; pool.x[i] = pool.prevX[i] = x; pool.y[i] = pool.prevY[i] = y;
  return i;
};
const enemy = (kind: number, x: number, y: number, hp: number, elite = false, share = 1) => {
  const i = put(E, kind, x, y);
  E.hp[i] = hp * share; E.maxHp[i] = hp; E.slow[i] = 1; E.shield[i] = 0; E.lit[i] = 0; E.vx[i] = 0; E.elite[i] = elite ? 1 : 0;
  return i;
};
const W = kindOf('warhead'), D = kindOf('dart'), S = kindOf('scout'), M = kindOf('swarmer'), H = kindOf('hulk');
/** A falling missile that is heading for `to`. */
const falling = (kind: number, x: number, y: number, to: number) => { const i = enemy(kind, x, y, 1e6); E.vx[i] = (to - x) / ((850 - y) / (ENEMIES[kind]!.speed * 1.35)) / 60; return i; };
const drop = (pool: EnemyPool | ProjectilePool, i: number) => {
  const last = --pool.count;
  for (const v of Object.values(pool)) if (ArrayBuffer.isView(v)) (v as Float64Array)[i] = (v as Float64Array)[last]!;
};
const patch = (kind: (typeof GROUND_KINDS)[number], x: number, y: number, radius: number, ticks = 9999) => {
  const i = G.count++;
  G.kind[i] = GROUND_KINDS.indexOf(kind); G.x[i] = x; G.y[i] = y; G.radius[i] = radius; G.remaining[i] = ticks;
};

/** A full field that stays full: 400 enemies and 600 projectiles, with hits, deaths and splashes at a high rate. */
function flood(events: SimEvent[], enemies: number, shots: number): void {
  const tick = state.tick, kinds = scene === 'stress' ? [W, D, S, M, W, kindOf('warden'), kindOf('splitter'), kindOf('mender'), kindOf('weaver'), kindOf('bomber')] : [W, D, S, M];
  while (E.count < enemies) { const i = enemy(rnd() < 0.12 ? H : kinds[Math.floor(rnd() * kinds.length)]!, 20 + rnd() * 500, rnd() * 780, 30, rnd() < 0.02, 0.2 + rnd() * 0.8); if (E.kind[i] === kindOf('warden')) E.shield[i] = 5; if (E.kind[i] === W || E.kind[i] === D) E.vx[i] = (rnd() - 0.5) * 0.4; }
  while (P.count < shots) {
    const rack = TUNING.racks[P.count % 3]!, dice = rnd(), kind = dice < 0.1 ? 2 : dice < 0.4 ? 1 : dice < 0.45 ? shotOf('drone') : dice < 0.48 ? shotOf('bolt') : 0, i = put(P, kind, rack.x, rack.y - rnd() * 60);
    P.vx[i] = (rnd() - 0.5) * 6; P.vy[i] = -4 - rnd() * 3; P.target[i] = E.id[Math.floor(rnd() * E.count)]!;
  }
  const at = new Map<number, number>();
  for (let i = 0; i < E.count; i++) { at.set(E.id[i]!, i); E.lit[i] = Math.abs(E.x[i]! - gun.x) < (gun.y - E.y[i]!) * TUNING.lock.halfWidth + 10 ? 1 : 0; E.slow[i] = i % 7 === 0 ? 0.5 : 1; }
  for (let i = P.count - 1; i >= 0; i--) {
    const e = at.get(P.target[i]!);
    P.prevX[i] = P.x[i]!; P.prevY[i] = P.y[i]!;
    if (e === undefined || E.id[e] !== P.target[i]) { P.target[i] = E.id[Math.floor(rnd() * E.count)]!; }
    else {
      const dx = E.x[e]! - P.x[i]!, dy = E.y[e]! - P.y[i]!, d = Math.max(1, Math.hypot(dx, dy));
      P.vx[i]! += ((dx / d) * 6 - P.vx[i]!) * 0.05; P.vy[i]! += ((dy / d) * 6 - P.vy[i]!) * 0.05;
      if (d < 22) {
        const amount = 4 + Math.floor(rnd() * 30), x = E.x[e]!, y = E.y[e]!;
        events.push({ tick, kind: 'hit', target: E.id[e]!, x, y, amount, colour: P.kind[i] === 2 ? 'red' : 'green', focused: E.lit[e] === 1, armoured: E.kind[e] === H });
        if (P.kind[i] === 2) events.push({ tick, kind: 'splash', x, y, radius: 72, colour: 'red' });
        if (scene === 'stress' && rnd() < 0.2) { const o = Math.floor(rnd() * E.count); events.push({ tick, kind: 'arc', from: { x, y }, to: { x: x + clampTo(E.x[o]! - x, 120), y: y + clampTo(E.y[o]! - y, 120) }, colour: 'magenta', rail: false }); }
        E.hp[e]! -= amount * 0.6;
        if (E.hp[e]! <= 0) { events.push({ tick, kind: 'death', id: E.id[e]!, enemy: ENEMIES[E.kind[e]!]!.id, x, y, light: 1, elite: false }); drop(E, e); at.clear(); for (let k = 0; k < E.count; k++) at.set(E.id[k]!, k); }
        drop(P, i);
        continue;
      }
    }
    P.x[i]! += P.vx[i]!; P.y[i]! += P.vy[i]!;
  }
}
const clampTo = (v: number, most: number) => Math.max(-most, Math.min(most, v));

/** Seven states of each kind, one row per kind. */
function grid(kinds: readonly number[]): void {
  E.count = 0;
  kinds.forEach((kind, row) => {
    const y = 130 + row * (660 / kinds.length), shield = kind === kindOf('warden') ? 1 : 0;
    const add = (x: number, elite = false, share = 1, held = shield) => { const i = enemy(kind, x, y, 100, elite, share); E.shield[i] = held; return i; };
    add(45); add(117, false, 0.5, shield * 0.4); add(189, false, 0.2, 0);
    E.slow[add(261)] = 0.55; E.slow[add(333)] = 0; E.lit[add(405)] = 1; add(485, true, 0.6);
  });
}

// ---------- Weapons ----------
const events: SimEvent[] = [], emit = (e: SimEvent) => events.push(e);
const seeds = (n: number, top: number, bottom: number) => { for (let i = 0; i < n; i++) enemy([S, M, M, S, H, M, S][i % 7]!, 40 + ((i * 97) % 460), top + ((i * 61) % (bottom - top)), 60); };
function march(speed: number, top: number, bottom: number): void {
  for (let i = 0; i < E.count; i++) { E.prevX[i] = E.x[i]!; E.prevY[i] = E.y[i]!; E.y[i]! += speed; if (E.y[i]! > bottom) E.y[i] = E.prevY[i] = top; }
}
function fly(): void {
  for (let i = P.count - 1; i >= 0; i--) { P.prevX[i] = P.x[i]!; P.prevY[i] = P.y[i]!; P.x[i]! += P.vx[i]!; P.y[i]! += P.vy[i]!; if (P.y[i]! > 850 || P.y[i]! < -60) drop(P, i); }
  for (let i = 0; i < G.count; i++) if (G.remaining[i]! > 0 && G.remaining[i]! < 5000) G.remaining[i]!--;
}
const hurtAt = (i: number, amount: number, colour: 'red' | 'green' | 'blue') => emit({ tick: state.tick, kind: 'hit', target: E.id[i]!, x: E.x[i]!, y: E.y[i]!, amount, colour, focused: false, armoured: false });
const floating = new Map<number, number>();
function weapon(t: number): void {
  const w = state.weapons[0]!, tick = state.tick;
  w.rank = num('rank', 3);
  if (WEAPON === 'scorch-jet') {
    march(0.4, 420, 760); w.targets = [];
    for (let i = 0; i < E.count; i++) { const dx = E.x[i]! - gun.x, dy = E.y[i]! - gun.y; if (Math.hypot(dx, dy) < 330 && Math.abs(dx) < -dy * 0.6) { w.targets.push(E.id[i]!); if (t % 9 === i % 9) hurtAt(i, 6, 'red'); } }
  } else if (WEAPON === 'rail-driver') {
    march(0.4, 60, 700);
    if (t % 70 === 10) { const x = gun.x + ((state.aim.x - gun.x) * gun.y) / (gun.y - state.aim.y); emit({ tick, kind: 'fire', slot: 0, weapon: WEAPON, target: 1 }); emit({ tick, kind: 'arc', from: gun, to: { x, y: 0 }, colour: 'green', rail: true }); for (let i = 0; i < E.count; i++) { const lx = gun.x + (x - gun.x) * ((gun.y - E.y[i]!) / gun.y); if (Math.abs(lx - E.x[i]!) < 32) hurtAt(i, 64, 'green'); } }
  } else if (WEAPON === 'arc-coil') {
    march(0.4, 60, 700);
    if (t % 36 === 6) { emit({ tick, kind: 'fire', slot: 0, weapon: WEAPON, target: 1 }); let x: number = gun.x, y: number = gun.y, i = Math.floor(rnd() * E.count); for (let k = 0; k < 6; k++) { emit({ tick, kind: 'arc', from: { x, y }, to: { x: E.x[i]!, y: E.y[i]! }, colour: 'green', rail: false }); hurtAt(i, 18, 'green'); x = E.x[i]!; y = E.y[i]!; let best = i, near = 1e9; for (let j = 0; j < E.count; j++) { const d = Math.hypot(E.x[j]! - x, E.y[j]! - y) + ((j * 7 + k) % 5) * 30; if (j !== i && d < near) { near = d; best = j; } } i = best; } }
  } else if (WEAPON === 'gravity-charge') {
    const cycle = t % 170;
    if (cycle === 4) { emit({ tick, kind: 'fire', slot: 0, weapon: WEAPON, target: 1 }); const i = put(P, shotOf('charge'), gun.x, gun.y); P.vx[i] = -1.6; P.vy[i] = -9; }
    fly();
    const age = cycle - 56, duration = COMBAT.gravity.ticks - 1;
    march(age < 0 || age > duration ? 0.3 : 0, 60, 640);
    if (!age) {
      P.count = 0;
      patch('pull', 232, 318, 110, COMBAT.gravity.ticks);
      for (let i = 0; i < E.count; i++) {
        const def = ENEMIES[E.kind[i]!]!;
        if (def.id !== 'meteor' && def.radius < COMBAT.gravity.heavyRadius && Math.hypot(E.x[i]! - 232, E.y[i]! - 318) <= 110) floating.set(i, E.y[i]!);
      }
    }
    if (age >= 0 && age < duration) {
      const f = (age + 1) / duration;
      for (const [i, y] of floating) E.y[i] = y - COMBAT.gravity.height * f * (2 - f);
    } else if (age === duration) {
      G.count = 0;
      for (const [i, y] of floating) E.y[i] = y;
      floating.clear();
      emit({ tick, kind: 'splash', x: 232, y: 318, radius: 110, colour: 'green' });
      for (let i = 0; i < E.count; i++) if (Math.hypot(E.x[i]! - 232, E.y[i]! - 318) <= 110) hurtAt(i, 30, 'green');
    }
  } else if (WEAPON === 'shield-pylon') {
    march(0.8, 500, 846);
    const max = 100, hp = Math.max(0, max - Math.floor((t % 260) / 20) * (num('drain', 9)));
    if (t % 260 === 1) emit({ tick, kind: 'fire', slot: 0, weapon: WEAPON, target: 0 });
    state.barrier = { hp, maxHp: max };
    if (t % 20 === 0 && hp > 0) emit({ tick, kind: 'barrier', x: 60 + rnd() * 420, amount: 9, broke: false });
    if (t % 260 === 230) { emit({ tick, kind: 'barrier', x: 270, amount: 9, broke: true }); emit({ tick, kind: 'splash', x: gun.x, y: gun.y, radius: 220, colour: 'blue' }); }
    if (t % 260 >= 230) state.barrier = null;
  } else if (WEAPON === 'siege-rocket') {
    march(0.3, 60, 600); fly();
    if (t % 60 === 5) { emit({ tick, kind: 'fire', slot: 0, weapon: WEAPON, target: 1 }); const i = put(P, 2, 226, 780); P.vx[i] = rnd() * 3 - 1; P.vy[i] = -6; }
    if (t % 60 === 58) { const x = P.x[0] ?? 250, y = P.y[0] ?? 400; emit({ tick, kind: 'splash', x, y, radius: 92, colour: 'red' }); if (P.count) drop(P, 0); if (G.count < 4) patch('fire', x, y, 92, 160); }
  }
}

// ---------- Attack close-ups ----------
const pill = scene === 'boost' ? boostPill() : null;
const boost = BOOST_IDS.find(id => id === query.get('boost')) ?? 'overdrive';
const stage = document.querySelector<HTMLElement>('#stage')!;
if (pill) stage.append(pill.el);

function capsule(t: number): void {
  const tick = state.tick, age = (t - 1) % 300;
  if (age === 0) {
    state.boost = { boost, x: 411, y: 245, flight: 60, wait: 60, total: 210, left: 210 };
    emit({ tick, kind: 'boost', boost, x: 411, y: 245, on: false });
  } else if (state.boost) {
    const b = state.boost;
    if (b.wait > 0) {
      if (!--b.wait) emit({ tick, kind: 'boost', boost, x: gun.x, y: gun.y, on: true });
    } else if (!--b.left) state.boost = null;
  }
}

function swarm(t: number): void {
  const tick = state.tick, age = (t - 1) % 140, gap = 3, flight = 76;
  const n = age / gap;
  if (n < count && Number.isInteger(n)) {
    const queen = count >= 7 && n === count - 1;
    const i = put(P, shotOf(queen ? 'queen' : 'missile'), gun.x, gun.y);
    P.target[i] = E.id[n]!;
    emit({ tick, kind: 'fire', slot: 0, weapon: 'seeker-missiles', target: P.target[i]! });
  }
  for (let i = P.count - 1; i >= 0; i--) {
    const j = E.id.indexOf(P.target[i]!), f = (age - j * gap) / flight;
    const x = E.x[j]!, y = E.y[j]!, side = j % 2 ? 1 : -1;
    if (f >= 1) {
      hurtAt(j, 16, 'green');
      if (P.kind[i] === shotOf('queen')) emit({ tick, kind: 'splash', x, y, radius: 94, colour: 'green' });
      drop(P, i);
      continue;
    }
    // A separate curved path to each machine, alternating sides.
    const bow = side * (160 - 110 * j / count);
    P.prevX[i] = P.x[i]!; P.prevY[i] = P.y[i]!;
    P.x[i] = gun.x + (x - gun.x) * f + bow * 4 * f * (1 - f);
    P.y[i] = gun.y + (y - gun.y) * f;
    P.vx[i] = (x - gun.x + bow * 4 * (1 - 2 * f)) / flight;
    P.vy[i] = (y - gun.y) / flight;
  }
}

const chain = [[104, 584], [404, 476], [170, 364], [444, 206], [76, 133]] as const;
function ricochet(t: number): void {
  const tick = state.tick, age = (t - 1) % 114, leg = Math.floor(age / 18);
  if (age % 18 === 0 && leg <= chain.length) {
    P.count = 0;
    const from = chain[leg - 1], to = chain[leg], x = from?.[0] ?? gun.x, y = from?.[1] ?? gun.y;
    if (from) hurtAt(leg - 1, 12, 'green');
    if (!to) return;
    if (from) emit({ tick, kind: 'bounce', x, y, colour: 'green' });
    else emit({ tick, kind: 'fire', slot: 0, weapon: 'popgun', target: E.id[0]! });
    const i = put(P, shotOf(from ? 'bounce' : 'slug'), x, y);
    P.vx[i] = (to[0] - x) / 18; P.vy[i] = (to[1] - y) / 18;
    P.target[i] = E.id[leg]!;
  }
  fly();
}

/** Compare actual rank-one stats from the seven item steps, including the two kinds of blade. */
function sizes(): void {
  const widths = new Float32Array(P.capacity);
  Object.assign(P, { previewWidth: widths });
  const label = (text: string, x: number, y: number) => {
    const el = document.createElement('span');
    el.textContent = text;
    el.style.cssText = `position:absolute;z-index:1;left:${x / 5.4}%;bottom:calc(var(--field-h) * ${1 - y / 960});transform:translate(-50%,50%);font:bold calc(var(--field-h) * .021) system-ui;color:#fff0bc;text-shadow:0 2px 3px #10151b`;
    stage.append(el);
  };
  const rows = [80, 130, 192, 264, 346, 440, 544, 656, 780];
  TIER_NAMES.forEach((name, i) => label(name, 36, rows[i]!));
  for (const [name, x, kind, weapon, key] of [
    ['Boulder', 141, 'boulder', 'siege-rocket', 'roll'], ['Blade', 257, 'blade', 'buzz-blade', 'width'],
    ['Saw', 363, 'blade', 'buzz-blade', 'width'], ['Rocket', 480, 'rocket', 'siege-rocket', 'splash'],
  ] as const) {
    label(name, x, 38);
    const build = SET_DEFS.flatMap(set => set.builds).find(b => b.name === name)!;
    build.steps.forEach(({ effect }, row) => {
      const i = put(P, shotOf(kind), x, rows[row]!);
      const weapons = [{ weapon, rank: 1, cooldown: 0, targets: [], ramp: 0, end: null }];
      widths[i] = weaponNumber({ ...state, weapons, config: { ...config, effects: [effect] } }, weapon, key);
      P.vy[i] = -0.1;
    });
  }
}

// ---------- The wall and the saws ----------
/** What a gun can do at its level, from the numbers the rules use. */
const numbers = ({ turret, level }: { turret: TurretId; level: number }) => { const def = TURRETS.find((d) => d.id === turret)!; return def.steps.reduce<Record<string, number>>((all, s) => (level >= s.level ? { ...all, ...s.stats } : all), { ...def.stats }); };
function wallTick(): void {
  const tick = state.tick, by = (score: (i: number) => number) => Array.from({ length: E.count }, (_, i) => i).filter((i) => E.y[i]! > 0).sort((a, b) => score(a) - score(b));
  for (const t of state.turrets) {
    const n = numbers(t), low = by((i) => -E.y[i]!), near = t.turret === 'chatter-gun' ? by((i) => Math.hypot(E.x[i]! - t.x, E.y[i]! - t.y)) : low;
    if (t.cooldown > 0) t.cooldown--;
    if (t.turret === 'cold-lamp') { const held = low.slice(0, n['count']); t.targets = held.map((i) => E.id[i]!); for (const i of held) E.slow[i] = 0.5; if (held.length) { t.aimX = E.x[held[0]!]!; t.aimY = E.y[held[0]!]!; } continue; }
    if (t.cooldown > 0 || (!near.length && t.turret !== 'repair-crane')) continue;
    t.cooldown = t.cooldownMax = Math.min(n['cooldown']!, 160);
    if (t.turret === 'repair-crane') continue;
    const first = near[0]!, dx = E.x[first]! - t.x, dy = E.y[first]! + 20 - t.y, d = Math.hypot(dx, dy);
    t.aimX = E.x[first]!; t.aimY = E.y[first]!;
    if (t.turret === 'spark-pole') { let from = { x: t.x, y: t.y }; for (const i of near.slice(0, n['jumps'])) { const to = { x: E.x[i]!, y: E.y[i]! }; emit({ tick, kind: 'arc', from, to, colour: 'magenta', rail: false }); from = to; } }
    else for (let k = 0; k < (n['count'] ?? 1); k++) {
      const slug = t.turret === 'chatter-gun', i = put(P, shotOf(slug ? 'slug' : t.turret === 'scrap-mortar' ? 'rocket' : 'missile'), t.x, t.y), speed = slug ? 13 : 7, side = slug ? 0 : (k - ((n['count'] ?? 1) - 1) / 2) * 1.6;
      P.vx[i] = (dx / d) * speed + side; P.vy[i] = (dy / d) * speed; P.target[i] = slug ? 0 : E.id[near[k % near.length]!]!;
    }
  }
}
/** Out along the aim, slower and slower, and back the same way. */
const flying = new Map<number, { dx: number; dy: number; age: number }>();
function saws(): void {
  const tick = state.tick, n = num('blades', 1), aim = Math.atan2(state.aim.x - gun.x, gun.y - state.aim.y), flight = 38, pull = (2 * 760) / flight / flight;
  if (tick % 72 === 1) {
    emit({ tick, kind: 'fire', slot: 0, weapon: 'buzz-blade', target: 0 });
    for (let k = 0; k < n; k++) { const turn = aim + (k - (n - 1) / 2) * 0.16, i = put(P, shotOf('blade'), gun.x, gun.y); P.target[i] = 0; flying.set(P.id[i]!, { dx: Math.sin(turn), dy: -Math.cos(turn), age: 0 }); }
  }
  for (let i = P.count - 1; i >= 0; i--) {
    const f = flying.get(P.id[i]!);
    if (!f) continue;
    const speed = pull * (flight - f.age);
    P.vx[i] = f.dx * speed; P.vy[i] = f.dy * speed;
    if (++f.age === flight * 2) { flying.delete(P.id[i]!); drop(P, i); }
  }
}

// ---------- Bosses ----------
const boss = bossDefs.find((b) => b.id === query.get('boss')) ?? bossDefs[0]!, second = num('half', 1) === 2;
const preview = bossDefs.flatMap(d => d.traits ?? []).find(d => d.kind === query.get('trait'));
if (preview) bossDefs[bossDefs.indexOf(boss)] = { ...boss, traits: [preview] };
const road = ROADS.find(r => r.id === query.get('road')) ?? ROADS[0]!;
const attack = [...boss.attacks, ...boss.second.attacks].find((a) => a.id === query.get('attack')) ?? boss.attacks[0]!;
const flip = second ? -1 : 1;
let hulk = 0;
const mini = scene === 'leave' || query.has('mini'), size = mini ? BOSS.miniSize : 1;
function raise(share: number): void {
  const i = enemy(kindOf(boss.id), 270, boss.y, 1000, false, share);
  hulk = E.id[i]!;
  state.boss = { boss: boss.id, id: hulk, second, stunned: 0, attack: null, mini, ...restingBoss(), trait: restingTrait() };
}
function warn(wind: number, lit: number): void {
  const x = E.x[0]!, y = E.y[0]!, n = attack.marks.length, to = (from: number, end: number | undefined) => from + ((end ?? from) - from) * wind;
  state.boss!.attack = { id: attack.id, warnTicks: attack.warnTicks, tick: Math.round(wind * attack.warnTicks), rule: attack.rule ?? 'all', real: num('real', 0), marks: attack.marks.map((m, i) => ({
    x: x + to(m.x, m.to?.x) * flip * size, y: y + to(m.y, m.to?.y) * size, radius: m.radius * size, need: m.need, lit: Math.round(Math.max(0, Math.min(1, lit * n - i)) * m.need), gesture: m.gesture ?? 'tap', path: m.path ? [{ x: 0, y: 0 }, ...m.path].map(p => ({ x: x + (m.x + p.x) * flip * size, y: y + (m.y + p.y) * size })) : null, open: !m.open || (wind >= m.open[0] && wind < m.open[1]),
  })) };
}
function bossTick(t: number): void {
  const tick = state.tick, b = state.boss;
  if (hulk && b) { E.prevX[0] = E.x[0]!; E.prevY[0] = E.y[0]!; E.x[0] = 270 + Math.sin(t * 0.013) * boss.sway * 0.8; }
  if (scene === 'boss' && b && preview) {
    const c = t % 240, trait = preview.kind, v = b.trait;
    const signal = (on: boolean) => emit({ tick, kind: 'boss-trait', trait, on, x: E.x[0]!, y: E.y[0]! });
    switch (trait) {
      case 'shell': v.shut = Number(c < 120); if (c === 120 || !c) signal(!c); break;
      case 'plates': E.shield[0] = c < 150 ? 100 : 0; if (c === 150 || !c) signal(!c); break;
      case 'adapt': v.learned = main; break;
      case 'helpers': if (t === 1) seeds(10, 380, 670); break;
      case 'brood':
        if (t % 90 === 1) {
          E.count = 1;
          signal(true);
          for (let i = 0; i < 5; i++) enemy(S, E.x[0]! + (i - 2) * 32, E.y[0]! + 35, 30);
        }
        for (let i = 1; i < E.count; i++) { E.prevY[i] = E.y[i]!; E.y[i]! += 4; }
        break;
      case 'engine': if (!query.has('hp')) E.hp[0] = E.maxHp[0]! * (1 - c / 240); break;
      case 'orbit': E.x[0] = 270 + Math.sin(t * 0.026) * 126; E.y[0] = boss.y + Math.cos(t * 0.026) * 72; break;
      case 'descend': v.sunk = Math.min(c / 200, (240 - c) / 40); E.y[0] = boss.y + v.sunk * 330; break;
      case 'blink':
        E.x[0] = c < 120 ? 144 : 396;
        if (!c || c === 120) { v.blinked = tick; signal(true); }
        break;
      case 'countdown': {
        const breaks = t % 480 < 240;
        v.count = c < 180 ? c / 180 : 0;
        v.stopped = v.count * (breaks ? 1 : 0.42);
        if (c === 1 || c === 180) signal(c === 1 || !breaks);
        break;
      }
    }
    if (!query.has('wind')) return;
  }
  if (scene === 'leave' && b && t === 40) {
    emit({ tick, kind: 'boss-leave', boss: boss.id, x: E.x[0]!, y: E.y[0]! });
    drop(E, 0); state.boss = null;
  }
  if (scene === 'boss' && b) {
    const x = E.x[0]!, y = E.y[0]!, gesture = query.get('gesture'), combo = num('combo', 0);
    if (num('last', 0)) {
      b.last = b.second = true;
      if (t === 10) emit({ tick, kind: 'boss-last' });
    }
    if (combo) Object.assign(b.combo, { count: combo, best: combo, left: 60 });
    if (num('spots', 0)) {
      b.stunned = 120;
      b.spots.splice(0, b.spots.length, ...[-1, 1].map(id => ({ id, x: x + id * 57, y, radius: 24, left: 120 - t % 120, total: 120 })));
    }
    if (gesture === 'slide' || gesture === 'hold' || gesture === 'order') {
      const lit = num('lit', t % 180 / 180), count = gesture === 'order' ? 3 : 1;
      b.attack = { id: attack.id, rule: 'all', real: 0, warnTicks: 180, tick: t % 180, marks: Array.from({ length: count }, (_, i) => ({
        x: x + (count === 3 ? (i - 1) * 115 : 0), y: y + 135, gesture, radius: 36, open: true,
        need: 100, lit: Math.max(0, Math.min(1, lit * count - i)) * 100,
        path: gesture === 'slide' ? [{ x: x - 156, y: y + 154 }, { x, y: y + 100 }, { x: x + 156, y: y + 154 }] : null,
      })) };
      if (combo && t % 60 === 30) emit({ tick, kind: 'boss-tap', x, y: y + 135, on: 'mark', combo, amount: 78 });
    } else if (num('spots', 0)) b.attack = null;
    else if (query.has('wind')) warn(num('wind', 0.6), num('lit', 0));
    else { const c = t % 240; if (c === 30) emit({ tick, kind: 'boss-warning', attack: attack.id, ticks: attack.warnTicks }); if (c >= 30 && c < 180) warn((c - 30) / 150, num('lit', 0) * Math.max(0, (c - 70) / 100)); if (c === 180) { const done = num('lit', 0) >= 1; b.attack = null; b.stunned = done ? 50 : 0; emit({ tick, kind: 'boss-attack', attack: attack.id, stopped: done, x: E.x[0]!, y: E.y[0]! }); } if (b.stunned > 0) b.stunned--; }
  }
  if (scene === 'strike' || scene === 'stopped') {
    const good = scene === 'stopped';
    if (t < 40) warn(0.6 + t / 100, good ? t / 40 : 0.2);
    if (t === 40) { b!.attack = null; if (good) b!.stunned = 120; emit({ tick, kind: 'boss-attack', attack: attack.id, stopped: good, x: E.x[0]!, y: E.y[0]! }); if (!good && attack.hit.damage) emit({ tick, kind: 'base-hit', enemy: null, x: 270, amount: 15, hp: 85 }); }
    if (b!.stunned > 0) b!.stunned--;
  }
  if (scene === 'stun') b!.stunned = 60;
  if (scene === 'enter') { if (t === 1) emit({ tick, kind: 'boss-start', boss: boss.id, id: hulk }); E.y[0] = -boss.radius + (boss.y + boss.radius) * Math.min(1, t / 90); }
  if (scene === 'second' && t === 40) { b!.second = true; emit({ tick, kind: 'boss-second' }); }
  if (scene === 'death' && t === 40) { const x = E.x[0]!, y = E.y[0]!; emit({ tick, kind: 'death', id: hulk, enemy: boss.id, x, y, light: 70, elite: mini }); if (!mini) emit({ tick, kind: 'boss-death', boss: boss.id, x, y }); drop(E, 0); state.boss = null; }
}

const start = () => {
  if (scene === 'swarm') for (let j = 0; j < count; j++) {
    const side = j % 2 ? 1 : -1, pair = Math.floor(j / 2);
    enemy(j === count - 1 ? H : S, 270 + side * (164 - pair * 26), 152 + pair * 40 + side * 24, 100);
  }
  if (scene === 'ricochet') {
    for (const [x, y] of chain) enemy(S, x, y, 100);
    state.aim.x = chain[0][0]; state.aim.y = chain[0][1];
  }
  if (scene === 'sizes') { sizes(); state.aim.auto = true; }
  if (scene === 'volley') for (let i = 0; i < 9; i++) enemy(i % 4 === 3 ? H : i % 3 === 1 ? M : S, 60 + i * 52, 120 + (i % 3) * 70, 40);
  if (scene === 'beam') { enemy(H, 300, 230, 1e6, true, 0.7); enemy(H, 400, 330, 1e6); for (let i = 0; i < 12; i++) enemy(i % 2 ? M : S, 40 + i * 42, 90 + (i % 4) * 45, 1e6); }
  if (scene === 'elite' || scene === 'core') { enemy(H, 270, 380, 100, true, 0.3); for (let i = 0; i < 8; i++) enemy(i % 2 ? M : S, 60 + i * 60, 200 + (i % 3) * 60, 1e6); }
  if (scene === 'fall') { falling(W, 40, 20, 210); falling(W, 500, 60, 330); falling(D, 420, 200, 480); falling(D, 450, 160, 505); falling(W, 200, 330, 100); falling(D, 90, 420, 60); falling(W, 350, 470, 420); }
  if (scene === 'landing') { falling(W, 170, 610, 120); falling(W, 330, 700, 390); falling(D, 420, 690, 470); falling(D, 60, 660, 40); falling(W, 200, 60, 260); }
  if (scene === 'burst') { falling(W, 120, 130, 220); falling(W, 420, 400, 330); falling(W, 160, 660, 190); falling(D, 330, 200, 300); }
  // &world=0..3 shows all sixteen, in pairs of regular and elite.
  if (scene === 'kinds' || (scene === 'foes' && query.has('world'))) {
    E.count = 0;
    SHAPES.forEach((id, i) => {
      const x = 65 + (i % 4) * 134, row = Math.floor(i / 4);
      for (const elite of [false, true]) {
        const y = (elite ? [166, 323, 480, 670] : [82, 222, 395, 546])[row]!;
        const slot = enemy(kindOf(id), x, y, 100, elite);
        if (id === 'warden') E.shield[slot] = 1;
      }
    });
  } else if (scene === 'foes') grid((query.get('kinds')?.split(',') as EnemyId[] | undefined ?? (['warden', 'splitter', 'mender', 'weaver', 'bomber'] as const)).map(kindOf));
  if (scene === 'tethers') { enemy(kindOf('mender'), 150, 300, 40); enemy(H, 260, 360, 60, false, 0.5); enemy(kindOf('mender'), 420, 240, 40); enemy(S, 340, 190, 40, false, 0.4); enemy(kindOf('bomber'), 120, 180, 40); enemy(kindOf('bomber'), 400, 460, 40); enemy(kindOf('weaver'), 260, 520, 30); E.shield[enemy(kindOf('warden'), 130, 520, 60)] = 1; enemy(kindOf('splitter'), 470, 340, 60); }
  if (scene === 'lost' && query.has('boss')) raise(num('hp', 0.17));
  if (scene === 'won' || scene === 'lost') { state.phase = scene; if (scene === 'lost') state.hp = 0; }
  if (scene === 'weapon') seeds(18, 60, 640);
  if (scene === 'ground') { patch('fire', 130, 200, 78); patch('frost', 390, 210, 90); patch('pull', 150, 470, 110); patch('mine', 380, 430, 60); patch('mine', 460, 560, 60); patch('fire', 330, 640, 60); seeds(10, 120, 600); }
  if (scene === 'drones' || scene === 'bolts' || scene === 'wild' || scene === 'skill') seeds(scene === 'wild' ? 60 : 16, 60, 640);
  if (['boss', 'strike', 'stopped', 'stun', 'enter', 'second', 'death', 'leave'].includes(scene)) { raise(num('hp', num('last', 0) ? 0.16 : second ? 0.4 : 0.9)); if (query.has('escort')) seeds(12, 340, 640); }
};
start();

let beat = 0;
const skill = (query.get('skill') ?? 'barrage') as SkillId;
function direct(): void {
  const t = ++beat, tick = ++state.tick;
  if (scene === 'road') {
    if (t % 240 === 1) {
      state.road = { id: road.id, from: 4, until: 7 };
      emit({ tick, kind: 'road', road: road.id });
      emit({ tick, kind: 'wave-start', wave: 4 });
    } else if (t % 240 === 135) emit({ tick, kind: 'road-paid', road: road.id });
  }
  else if (scene === 'swarm') swarm(t);
  else if (scene === 'ricochet') ricochet(t);
  else if (scene === 'boost') capsule(t);
  else if (scene === 'weapon') weapon(t);
  else if (scene === 'ground') { fly(); march(0.2, 120, 600); }
  else if (scene === 'drones') { if (t % 5 === 0 && P.count < 40) { const i = put(P, shotOf('drone'), 238, 784); P.vx[i] = rnd() * 6 - 3; P.vy[i] = -3 - rnd() * 3; } fly(); for (let i = 0; i < P.count; i++) { P.vx[i]! += Math.sin(t * 0.08 + i) * 0.4; } march(0.3, 60, 640); }
  else if (scene === 'bolts') { if (t % 24 === 1) { const i = put(P, shotOf('bolt'), 60 + rnd() * 420, 240); P.vx[i] = rnd() - 0.5; P.vy[i] = 3; } fly(); march(0.2, 60, 640); if (t % 90 === 1) patch('fire', 270, 500, 92, 80); if (t % 90 === 89) G.count = 0; state.weapons[0] = { weapon: 'lance-laser', rank: 4, cooldown: 0, targets: [E.id[3]!, E.id[5]!], ramp: 1, end: null }; }
  else if (scene === 'wild') { march(1, 40, 640); for (let k = 0; k < 2; k++) if (t % 3 === 0) { const i = Math.floor(rnd() * E.count), x = E.x[i]!, y = E.y[i]!; emit({ tick, kind: 'death', id: E.id[i]!, enemy: 'scout', x, y, light: 1, elite: false }); drop(E, i); enemy([S, M, H][Math.floor(rnd() * 3)]!, 30 + rnd() * 480, 40 + rnd() * 100, 60); if (rnd() < 0.3) emit({ tick, kind: 'splash', x, y, radius: 62, colour: 'yellow' }); } }
  else if (scene === 'skill') { march(0.4, 60, 640); if (t === 20) { emit({ tick, kind: 'skill', skill, x: 270, y: 400, radius: 130 }); state.skill = { id: skill, cooldown: 2000, cooldownMax: 2100, active: skill === 'barrage' || skill === 'swarm' ? 0 : 300, uses: 0, usesMax: 1 }; if (skill === 'bulwark') state.barrier = { hp: 70, maxHp: 70 }; } if (skill === 'deep-freeze' && t > 20) for (let i = 0; i < E.count; i++) { E.slow[i] = 0; E.y[i]! -= 0.4; } if (state.skill && state.skill.active > 0) state.skill.active--;
    if (t > 22 && t < 50 && (skill === 'barrage' || skill === 'swarm')) { const i = put(P, skill === 'swarm' ? shotOf('drone') : 0, skill === 'swarm' ? 238 : 20 + rnd() * 500, 800); P.vx[i] = skill === 'swarm' ? rnd() * 8 - 4 : 0; P.vy[i] = -6 - rnd() * 3; } fly(); }
  else if (scene === 'core') { if (t === 20) emit({ tick, kind: 'core', x: 380, y: 300 }); }
  else if (scene === 'arrive') { for (let i = 0; i < E.count; i++) { E.prevY[i] = E.y[i]!; E.y[i]! += 1; } if (t % 12 === 1) enemy((t / 12 | 0) % 10, 40 + rnd() * 460, -20, 50); }
  else if (scene === 'tethers') { for (let i = 0; i < E.count; i++) { E.prevX[i] = E.x[i]!; E.prevY[i] = E.y[i]!; } const w = 6; E.x[w] = 260 + (Math.abs(((t * 1.6) % 240) - 120) - 60) * 1.4; }
  else bossTick(t);
}

function ladder() {
  const set = SET_DEFS.find(s => s.id === arms?.set) ?? SET_DEFS[0]!, build = outfit.build ?? 0;
  stage.style.cssText = 'display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-template-rows:repeat(3,minmax(0,1fr));gap:2px;background:#263b48';
  for (const tier of ITEM_TIERS) {
    const tile = document.createElement('div'), label = document.createElement('strong');
    tile.style.cssText = 'position:relative;display:grid;place-items:center;background:radial-gradient(ellipse at center,#142939,#091621);overflow:hidden';
    label.textContent = TIER_NAMES[tier - 1]!;
    label.style.cssText = 'position:absolute;bottom:3%;font-size:clamp(13px,4vw,20px);color:#ffe8b9';
    const sample = finishSample(set.id, build, tier);
    sample.style.cssText = 'position:absolute;inset:0 0 12%;display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);place-items:center;opacity:' + num('effects', 1);
    for (const c of sample.querySelectorAll('canvas')) c.style.cssText = 'grid-area:1/1;width:100%;height:100%;min-height:0;object-fit:contain';
    tile.append(sample, label);
    stage.append(tile);
  }
  document.title = set.builds[build].gun + ' · All tiers';
  document.documentElement.dataset['ready'] = document.documentElement.dataset['frozen'] = 'true';
}
if (scene === 'ladder') ladder();
else play();

function play() {
  const view = createGameView(stage);
  const extra = (kind: string) => {
    const tick = state.tick;
    if (kind === 'elite') {
      const e = Array.from(E.elite.subarray(0, E.count)).indexOf(1);
      if (e < 0) return;
      events.push({ tick, kind: 'hit', target: E.id[e]!, x: E.x[e]!, y: E.y[e]!, amount: 84, colour: 'red', focused: true, armoured: false });
      events.push({ tick, kind: 'death', id: E.id[e]!, enemy: 'hulk', x: E.x[e]!, y: E.y[e]!, light: 12, elite: true });
      drop(E, e);
    } else if (kind === 'fusion') events.push({ tick, kind: 'fusion', colour: 'magenta' });
    else if (kind === 'wave') events.push({ tick, kind: 'wave-start', wave: 5 });
    else if (kind === 'splash') events.push({ tick, kind: 'splash', x: 270, y: 300, radius: 72, colour: 'red' });
  };
  const still = scene === 'sizes' || scene === 'kinds' || scene === 'foes' || scene === 'won' || scene === 'lost', freeze = num('freeze', Infinity);
  let queued = false, spent = 0, open = false;
  view.onFrame = (seconds) => {
    events.length = events.length && queued ? events.length : 0;
    queued = false;
    if (!open) return { state, alpha: 1, events: [], speed: clock.speed, paused: true };
    if (!paused && !still) clock.advance(seconds, () => {
      if (scene === 'stress') { state.tick++; for (let i = 0; i < E.count; i++) { E.prevX[i] = E.x[i]!; E.prevY[i] = E.y[i]!; E.y[i]! += 0.25; if (E.y[i]! > 820) E.y[i] = E.prevY[i] = -20; } flood(events, 400, 600); for (const w of state.weapons) { w.targets = [E.id[3]!, E.id[9]!]; w.ramp = (state.tick % 180) / 180; if (w === state.weapons[0]) w.end = { x: gun.x, y: 200 }; } }
      else if (!PLAY.includes(scene)) direct();
      else {
        if (!live && turrets.length) wallTick();
        if (!live && main === 'buzz-blade') saws();
        sim.step(); sim.drainEvents(events);
        // Nobody picks cards here.
        if (state.phase === 'draft') sim.send({ kind: 'skip', tick: state.tick, seq: 0 });
        if (scene === 'crowd') flood(events, 170, 70);
        if (scene === 'beam') E.slow[1] = 0.55;
        if (scene === 'burst') for (const [k, at] of [30, 60, 90, 105].entries()) if (state.tick === at) { const e = E.id.indexOf(500_000 + k); emit({ tick: at, kind: 'death', id: E.id[e]!, enemy: 'warhead', x: E.x[e]!, y: E.y[e]!, light: 1, elite: false }); drop(E, e); }
      }
      return true;
    });
    if (still && !paused) state.tick++;
    pill?.update(state.boost);
    if (!paused) spent += Math.min(seconds, 0.05);
    const frame = { state, alpha: clock.alpha, events, speed: clock.speed, paused };
    if (!paused && spent >= freeze) { paused = true; requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.dataset['frozen'] = 'true'; })); }
    return frame;
  };

  setViewSettings({ effects: num('effects', 1), flashes: !query.has('calm') });
  const read = document.querySelector<HTMLElement>('#read')!;
  if (!query.has('hide')) setInterval(() => { read.textContent = `${view.fps.toFixed(0)} fps, ${E.count} enemies, ${P.count} projectiles`; }, 500);
  const world = ['night', 'ice', 'toxic', 'void'][num('world', -1)];
  view.prepare(outfit, world ?? query.get('look') ?? 'night', num('stage', 1)).then(() => { view.reset(); open = true; clock.reset(); document.documentElement.dataset['ready'] = 'true'; }, (e: unknown) => { read.textContent = String(e); });
  Object.assign(window, { dev: { view, state, sim, clock, fire: (k: string) => { extra(k); queued = true; }, pause: (on: boolean) => { paused = on; }, phase: (p: SimState['phase']) => { state.phase = p; } } });
}
