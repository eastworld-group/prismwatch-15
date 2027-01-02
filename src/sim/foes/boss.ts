import { duelOf } from '../../data/duel';
import { stormTicks, tickDuel } from './duel';
import { PATTERN } from '../../data/signatures';
import { FIELD_W, type BossAttackDef, type BossDef, type WeaponId } from '../../contracts';
import { TAPS, BOSS, BOSSES, bossFor, movesOf, NEVER_SMALL, restingBoss, restingTrait, STAGES, summit, SUMMIT, TUNING } from '../../data';
import { bossPressure, endlessBoss, endlessGrowth, openingBossFactor, PRESSURE } from '../../data/tour';
import type { Battle } from '../core/battle';
import { hasNest } from '../core/roads';
import { hitGrowth } from '../combat/skills';
import { dropBolts } from './bolts';
import { kinds, spawnEnemy } from '../core/spawning';
import { escorts, scarOf, signal, tickTraits, traitScale, type HitBase } from './bossTraits';
import { triangle } from './enemies';
import { hurtBoss, tapClock, tickTaps } from './taps';

const definitions = new Map(BOSSES.map(b => [b.id, b]));
/** The boss as it fights here. One that comes back has learned something. */
const defOf = ({ state: { config, boss } }: Battle) => config.endless ? definitions.get(boss!.boss)! : bossFor(config.stage, boss!.boss);
/** The stage where each boss is first seen, small or not. */
const firstSeen = new Map(BOSSES.map(b => [b.id, STAGES.findIndex(d => d.waves.some(w => w.boss === b.id || w.mini === b.id)) + 1]));

// Keep warning orientation and the net timer in the replay hash.
type BossClock = Battle['bossClock'] & { tangleUntil?: number; flipped?: boolean; wander?: boolean };

export function tangled(run: Battle) {
  const clock: BossClock = run.bossClock;
  return run.state.tick < (clock.tangleUntil ?? 0);
}

/** He has leapt out of the picture and not come down yet. */
export function airborne(run: Battle) {
  const { boss, enemies: e } = run.state;
  return !!boss && run.bossClock.land !== undefined && e.y[e.id.indexOf(boss.id)]! <= 0;
}

// Reflect the target instead of the ray so steering and filling use the same geometry.
export function markTargetX(run: Battle, index: number) {
  const { boss, enemies: e } = run.state;
  if (!boss?.attack) return null;
  const attack = boss.attack, mark = attack.marks[index]!;
  if (mark.open === false || mark.lit >= mark.need || (attack.rule === 'true-one' && index !== attack.real)) return null;
  return attack.rule === 'mirror' ? 2 * e.x[e.id.indexOf(boss.id)]! - mark.x : mark.x;
}

export function startBoss(run: Battle) {
  const { state: s } = run;
  const wave = s.config.endless ? undefined : STAGES.find(stage => stage.id === s.config.stage)!.waves[s.wave - 1];
  const final = s.wave % TUNING.waves === 0, nest = !final && !wave?.mini && hasNest(run, s.wave);
  // A nest holds a boss the campaign has shown already. The two giants never come small, and nobody meets the last boss of the stage early.
  const { stage } = s.config, last = STAGES[stage - 1]!.waves.at(-1)!.boss;
  const known = stage === 1 && !s.config.endless ? BOSSES.slice(0, 1)
    : BOSSES.filter(b => !NEVER_SMALL.includes(b.id) && (s.config.endless || (firstSeen.get(b.id)! < stage && b.id !== last)));
  const mini = !!wave?.mini || nest;
  const bossId = nest ? known[run.combatRng.int(known.length)]!.id : wave?.mini ?? wave?.boss;
  const def = s.config.endless && final ? BOSSES[(s.wave / TUNING.waves - 1) % BOSSES.length] : bossId && definitions.get(bossId);
  if (!def) return;
  if (!(final && !mini) && s.enemies.count === s.enemies.capacity) return;
  const high = s.config.revision25 && s.config.ascension, own = high ? SUMMIT.stage : s.config.stage;
  let hp = def.hp * run.rules.hp * (mini ? BOSS.miniHp : s.config.endless ? BOSS.endlessHp : TUNING.bossHp[own - 1]!);
  if (s.config.revision18 && final && !mini) {
    if (s.config.endless) hp *= openingBossFactor(stage, s.wave);
    else if (!s.config.ascension) {
      hp *= TUNING.bossRelief[stage] ?? 1;
      if (s.config.revision21 && stage === TUNING.mirrorCirrus.stage) hp *= TUNING.mirrorCirrus.boss;
      if (s.config.revision24) hp *= TUNING.middleBoss[stage] ?? 1;
      if (s.config.revision25) hp *= (TUNING.grade[stage] ?? 1) * (s.config.revision27 ? TUNING.rise[Math.floor((stage - 1) / 10)] ?? 1 : 1);
      if (s.config.revision29) hp *= TUNING.chapterOne[stage] ?? 1;
      if (s.config.revision20) hp *= TUNING.pathBoss[stage] ?? 1;
      if (s.config.mobileRevision) hp *= TUNING.mobileBoss[stage] ?? 1;
    }
  }
  if (s.config.endless) {
    // The first boss already includes 14 waves of growth.
    hp *= TUNING.stageHp[s.config.stage - 1]! * (s.config.endlessPressure ? PRESSURE.start * endlessBoss(s.wave) : TUNING.endlessStart);
    if (s.config.revision21) hp *= bossPressure(s.wave);
    for (let n = TUNING.waves; n < s.wave; n++) hp *= endlessGrowth(n + 1, s.config.smoothEndless, s.config.endlessPressure, s.config.revision21, s.config.revision25);
  } else hp *= TUNING.stageHp[own - 1]! * (high ? summit(stage, s.config.ascension) : 1);
  // The last boss fights alone: what is left of the crowd pulls back. Otherwise the crowd is the wall, and nobody ever scratches the boss.
  if (final && !mini) {
    for (let j = s.enemies.count - 1; j >= 0; j--) run.removeEnemy(j);
    dropBolts(run);
  }
  const i = spawnEnemy(run, kinds.get(def.id)!, hp, FIELD_W / 2, 0, mini, -def.radius * (mini ? BOSS.miniSize : 1));
  if (nest) run.nested = true;
  const id = s.enemies.id[i]!;
  // What earlier tries broke stays broken. Full health does not change, so the bar shows it.
  if (final && !mini) { s.enemies.hp[i]! *= 1 - scarOf(run); run.metBoss = true; }
  s.boss = { id, boss: def.id, attack: null, stunned: 0, second: false, mini, ...restingBoss(), trait: restingTrait() };
  if (!s.config.endless && !s.config.ascension && final && !mini &&
      (s.config.revision30 ? stage <= 5 && duelOf(def.id) : s.config.revision28 && stage === 1 && def.id === 'rivetmaw')) {
    s.boss.duel = { round: 0, raw: 0, dive: 0, rest: 0, tapped: false };
  }
  const clock = run.bossClock;
  clock.start = s.tick;
  clock.traits = undefined;
  clock.taps = tapClock();
  clock.land = undefined;
  clock.crossed = false;
  clock.rest = clock.sway = clock.next = clock.blows = 0;
  run.emit({ tick: s.tick, kind: 'boss-start', boss: def.id, id });
}

export function isBoss(run: Battle, i: number) {
  const boss = run.state.boss;
  return boss !== null && boss.id === run.state.enemies.id[i];
}

// Combat hooks. Scale raw hits before armour, and skip the jammed slot before firing.
export function hitScale(run: Battle, i: number, weapon?: WeaponId) {
  if (!isBoss(run, i)) return 1;
  const boss = run.state.boss!;
  const scale = run.build.stats['boss-damage'] * (boss.stunned ? BOSS.exposed : 1);
  if (!boss.trait.shut && !boss.trait.learned) return scale;
  return scale * traitScale(boss.trait, defOf(run), weapon);
}

export function isJammed(run: Battle, slot: number) {
  return run.bossClock.jamSlot === slot && run.state.tick < run.bossClock.jamUntil;
}

/** Where the last moves of a boss begin in `movesOf`. */
const finaleFrom = (def: BossDef) => def.attacks.length + def.second.attacks.length;
/** The move after this one. The last moves come once, and the very last repeats. */
function following(def: BossDef, second: boolean, next: number) {
  const from = finaleFrom(def);
  if (next >= from) return Math.min(next + 1, from + def.finale!.length - 1);
  return (next + 1) % (second ? from : def.attacks.length);
}

function isOpen(mark: BossAttackDef['marks'][number], progress: number) {
  return !mark.open || (progress >= mark.open[0] && progress < mark.open[1]);
}

function resolve(run: Battle, i: number, def: BossDef, stopped: boolean, hitBase: HitBase) {
  const s = run.state, clock: BossClock = run.bossClock;
  const { enemies: e, boss, tick } = s;
  if (!boss?.attack) return;
  const { hit, restTicks, id } = movesOf(def)[clock.next]!;
  const { tap } = boss.attack;
  const counter = stopped && (tap ? tap.lit >= tap.need : (clock.taps.counter ?? 0) >= TAPS.counterShare);
  run.emit({ tick, kind: 'boss-attack', attack: id, stopped, ...(counter && { counter }), x: e.x[i]!, y: e.y[i]! });
  const engine = !boss.mini && def.traits?.find(t => t.kind === 'engine');
  const pace = engine ? engine.rest + (1 - engine.rest) * e.hp[i]! / e.maxHp[i]! : 1;
  clock.rest = Math.round(restTicks * (boss.second ? def.second.rest : 1) * (boss.last ? BOSS.lastRest : 1) * pace);
  if (!boss.mini) clock.next = following(def, boss.second, clock.next);
  const burners = !boss.mini && def.traits?.find(t => t.kind === 'burners');
  if (stopped) {
    if (burners && boss.trait.out < burners.pairs) {
      boss.trait.out++;
      signal(run, i, burners.kind, false);
    }
    run.blocked++;
    if (counter) {
      if (!tap && !s.config.weakPoints) hurtBoss(run, i, TAPS.counter);
      // Let a pending second strike resolve first. A real gesture earns the next volley.
      if (s.config.gunTier >= PATTERN.finish) run.combat.progress.clocks.patternAt = tick;
    }
    boss.stunned = (boss.second && id === 'pour' ? BOSS.pourStun : BOSS.stun) + clock.taps.stun;
    clock.taps.stun = 0;
    clock.rest = Math.max(boss.stunned, clock.rest + boss.attack.warnTicks - boss.attack.tick);
  } else {
    if (hit.damage) {
      const mark = boss.attack.marks[0]!;
      const share = boss.attack.rule === 'part' ? 1 - mark.lit / mark.need : 1;
      const dim = burners ? 1 - burners.dim * boss.trait.out : 1;
      hitBase(run, hit.damage * share * dim * run.rules.bossDamage, e.x[i]!, 'boss');
    }
    if (hit.tangleTicks) clock.tangleUntil = tick + 1 + hit.tangleTicks;
    if (hit.spawn) escorts(run, i, hit.spawn.enemy, hit.spawn.count);
    // A boss that out-heals the player would stall the run, so overtime ends all mending.
    const mends = tick - clock.start + 1 < run.rules.overtime && e.hp[i]! > 0;
    if (hit.heal && mends) e.hp[i] = Math.min(e.maxHp[i]! * (boss.mini ? 1 : 1 - scarOf(run)), e.hp[i]! + e.maxHp[i]! * hit.heal);
    if (hit.shield && mends) e.shield[i]! += e.maxHp[i]! * hit.shield;
    if (hit.jamTicks) {
      clock.jamSlot = run.combatRng.int(s.weapons.length);
      clock.jamUntil = tick + 1 + hit.jamTicks;
      s.weapons[clock.jamSlot]!.targets.length = 0;
    }
  }
  boss.attack = null;
  if (clock.land !== undefined) clock.sway = clock.land;
  clock.land = undefined;
}

// No fight lasts forever. A stopped attack buys time, so nobody loses to a boss that lies still.
function tickFury(run: Battle, i: number, hitBase: HitBase) {
  const { boss, enemies } = run.state, clock = run.bossClock, step = BOSS.rageDamage;
  const fury = boss!.fury ??= { in: (boss!.duel ? stormTicks : run.rules.overtime + BOSS.rage) - BOSS.arrival, hit: step * hitGrowth(run) };
  if (boss!.stunned || --fury.in > 0) return;
  const blow = step * ++clock.blows;
  fury.in = BOSS.escortInterval;
  fury.hit = (blow + step) * hitGrowth(run);
  hitBase(run, blow, enemies.x[i]!, 'boss');
}

/** Where it hangs around its place `t` ticks after it arrived: a share of its sway, and how far down. */
function travel(def: BossDef, t: number) {
  const { bob, dash, circle, stomp } = BOSS.moves;
  // Close to a sine, so a loop is round.
  const round = (v: number) => v * (2 - Math.abs(v));
  const dip = (at: number, ticks: number) => (1 - round(triangle(at + ticks / 4, ticks))) / 2;
  switch (def.move) {
    case 'bob': return { x: triangle(t, BOSS.swayTicks), y: bob.depth * dip(t, bob.ticks) };
    case 'dash': return { x: Math.max(-1, Math.min(1, triangle(t, dash.ticks) * dash.gain)), y: 0 };
    case 'circle': return { x: round(triangle(t, circle.ticks)), y: circle.depth * dip(t, circle.ticks) };
    case 'stomp': {
      // Down at once, then up again step by step.
      const at = t % stomp.ticks, up = Math.max(0, at - stomp.drop) / (stomp.ticks - stomp.drop) * stomp.steps, step = Math.floor(up);
      const down = at < stomp.drop ? at / stomp.drop : 1 - (step + Math.min(1, (up - step) / stomp.climb)) / stomp.steps;
      return { x: triangle(t, BOSS.swayTicks), y: stomp.depth * down };
    }
    default: return { x: triangle(t, BOSS.swayTicks), y: 0 };
  }
}

const hover = (def: BossDef, t: number, offset = 0) => {
  const at = travel(def, t);
  return { x: FIELD_W / 2 + offset + def.sway * at.x, y: def.y + at.y };
};

/** On the way up it is over its old place, on the way down over the new one. In between nothing can hit it. */
function leapTo(from: { x: number; y: number }, to: { x: number; y: number }, up: number, radius: number) {
  const { air, rise, fall } = BOSS.leap;
  if (up <= rise) return { x: from.x, y: from.y - (from.y + radius) * Math.max(0, up) / rise };
  return { x: to.x, y: -radius + (to.y + radius) * Math.max(0, up - air + fall) / fall };
}

type Attack = NonNullable<NonNullable<Battle['state']['boss']>['attack']>;
/** Puts every mark, and the line of a slide, where it is on the field now. */
function place(run: Battle, i: number, def: BossDef, marks: BossAttackDef['marks'], warning: Attack, size: number) {
  const { enemies: e } = run.state, clock: BossClock = run.bossClock, { wander } = BOSS;
  const progress = warning.tick / warning.warnTicks, flip = clock.flipped ? -size : size;
  const ground = clock.land === undefined ? null : hover(def, clock.land), drift = clock.wander && !ground;
  const cx = (ground?.x ?? e.x[i]!) + (drift ? wander.x * triangle(warning.tick, wander.xTicks) : 0);
  const cy = (ground?.y ?? e.y[i]!) + (drift ? wander.y * triangle(warning.tick, wander.yTicks) : 0);
  for (let j = 0; j < warning.marks.length; j++) {
    const mark = warning.marks[j]!, m = marks[j]!, to = m.to ?? m;
    mark.x = cx + (m.x + (to.x - m.x) * progress) * flip;
    mark.y = cy + (m.y + (to.y - m.y) * progress) * size;
    mark.open = ground ? warning.tick >= warning.warnTicks - BOSS.leap.air : isOpen(m, progress);
    mark.path?.forEach((point, k) => {
      const step = k ? m.path![k - 1]! : { x: 0, y: 0 };
      point.x = mark.x + step.x * flip;
      point.y = mark.y + step.y * size;
    });
  }
}

/** A small boss has had enough. It pays nothing. */
export function leaveBoss(run: Battle) {
  if (run.state.market === 'watching') delete run.state.market;
  const { state: s } = run, { boss, tick, enemies: e } = s, i = e.id.indexOf(boss!.id);
  run.emit({ tick, kind: 'boss-leave', boss: boss!.boss, x: e.x[i]!, y: e.y[i]! });
  s.boss = null;
  run.bossClock.jamSlot = -1;
  run.removeEnemy(i);
}

// Advance after deaths so a killing shot on the last warning tick cancels the attack.
// Warning tick zero is shown to the player before the first tick of aim is counted.
export function tickBoss(run: Battle, hitBase: HitBase) {
  const s = run.state, clock: BossClock = run.bossClock;
  const { boss, tick, enemies: e } = s;
  if (!boss) return;
  const i = e.id.indexOf(boss.id), def = defOf(run);
  const age = tick - clock.start + 1;
  if (boss.mini && age >= BOSS.miniTicks) return leaveBoss(run);
  if (!boss.mini && !boss.second && e.hp[i]! < BOSS.secondAt * e.maxHp[i]!) {
    boss.second = true;
    run.emit({ tick, kind: 'boss-second' });
  }
  if (!boss.mini && !boss.last && e.hp[i]! < BOSS.lastAt * e.maxHp[i]!) {
    boss.last = true;
    run.emit({ tick, kind: 'boss-last' });
  }
  // What it mends afterwards does not call the last moves off. The warning that runs now ends first, but nothing else may hit in between.
  if (!boss.mini && def.finale && e.hp[i]! < BOSS.finaleAt * e.maxHp[i]!) clock.crossed = true;
  if (clock.crossed && !boss.attack) boss.finale = true;
  // The boss cannot be displaced or frozen. Only its drift responds to slows.
  e.frozenUntil[i] = 0;
  const cryo = tick < e.cryoUntil[i]! ? 1 - e.cryoSlow[i]! : 0;
  const cyan = tick < e.cyanUntil[i]! ? TUNING.fusion.cyan.slow : 0;
  e.slow[i] = 1 - BOSS.slowShare * Math.max(cryo, cyan);
  const size = boss.mini ? BOSS.miniSize : 1;
  if (!boss.stunned) {
    const radius = def.radius * size;
    if (age > BOSS.arrival && clock.land === undefined) clock.sway += e.slow[i]!;
    let at = hover(def, clock.sway, clock.traits?.offset);
    if (clock.land !== undefined && boss.attack) at = leapTo(at, hover(def, clock.land), boss.attack.tick + 1 - boss.attack.warnTicks + BOSS.leap.air, radius);
    e.x[i] = at.x;
    e.y[i] = age >= BOSS.arrival ? at.y : -radius + (def.y + radius) * age / BOSS.arrival;
  }
  if (age < BOSS.arrival) return;
  if (!boss.mini) tickFury(run, i, hitBase);

  if (boss.duel) {
    if (e.hp[i]! > 0) tickDuel(run, i, def.y, hitBase);
    return;
  }
  const overtime = boss.mini ? -1 : age - run.rules.overtime;
  const warning = boss.attack;
  const aimed = !!warning && warning.marks.every((m, j) =>
    m.lit >= m.need || (warning.rule === 'true-one' && j !== warning.real));
  // Keep the original weapon and Auto checks. Give a human one second to beat them.
  const stopped = warning?.tap ? warning.tap.lit >= warning.tap.need ||
    (aimed && warning.tick >= Math.min(TAPS.burst.grace, warning.warnTicks - 1)) : aimed;
  if (warning?.tap && stopped) {
    warning.tap.open = false;
    // Cancel a leap before takeoff. In mid-air finish landing without
    // accepting more taps or changing who earned the interrupt.
    if (clock.land !== undefined && warning.tick < warning.warnTicks - BOSS.leap.air) clock.land = undefined;
  }
  if (!boss.mini && def.traits) tickTraits(run, i, def, overtime >= 0, stopped, hitBase);
  if (overtime >= 0 && overtime % BOSS.escortInterval === 0) escorts(run, i, BOSS.escort, BOSS.escortCount);
  // The city's barrier can break under those hits and take the boss with it.
  if (e.hp[i]! <= 0) return;
  if (boss.stunned) boss.stunned--;
  tickTaps(run, i, def.radius * size);
  if (clock.rest > 0 && --clock.rest > 0) return;
  if (!warning && boss.finale) clock.next = Math.max(clock.next, finaleFrom(def));
  const attack = movesOf(def)[clock.next]!;
  if (!warning) {
    if (boss.trait.shut) return;
    const warnTicks = attack.warnTicks - run.rules.warningCut;
    if (boss.mini && age + warnTicks >= BOSS.miniTicks) return;
    // Keep the side and the drift chosen now, even if the phase changes during the warning.
    clock.flipped = boss.second;
    clock.wander = boss.last;
    if (boss.last && (BOSS.leap.attacks as readonly string[]).includes(attack.id)) clock.land = run.combatRng.int(BOSS.swayTicks);
    const marks: BossAttackDef['marks'] = clock.land === undefined ? attack.marks : BOSS.leap.marks;
    delete clock.taps.counter;
    boss.attack = {
      id: attack.id, tick: 0, warnTicks, rule: attack.rule ?? 'all',
      real: attack.real ?? (attack.rule === 'true-one' ? run.combatRng.int(marks.length) : 0),
      ...(s.config.weakPoints && { focus: -1 }),
      ...(s.config.tapOnly && { tap: {
        x: Math.max(65, Math.min(FIELD_W - 65, e.x[i]!)), y: Math.max(166, e.y[i]! + 24),
        radius: TAPS.burst.radius, need: TAPS.burst.count, lit: 0, open: true, gesture: 'tap' as const, path: null,
      } }),
      marks: marks.map(m => ({
        x: 0, y: 0, radius: m.radius * size, need: m.need, lit: 0, open: false, gesture: s.config.weakPoints ? 'tap' : m.gesture ?? 'tap',
        path: !s.config.weakPoints && m.path ? [m, ...m.path].map(() => ({ x: 0, y: 0 })) : null,
      })),
    };
    place(run, i, def, marks, boss.attack, size);
    run.emit({ tick, kind: 'boss-warning', attack: attack.id, ticks: warnTicks });
    return;
  }
  const { air, rise, fall } = BOSS.leap, up = clock.land !== undefined;
  // Stopped in the air it drops at once, and lies stunned where it lands.
  if (up && stopped && warning.tick >= warning.warnTicks - air + rise) warning.tick = Math.max(warning.tick, warning.warnTicks - fall);
  warning.tick++;
  place(run, i, def, up ? BOSS.leap.marks : attack.marks, warning, size);
  if ((stopped && !up) || warning.tick >= warning.warnTicks) resolve(run, i, def, stopped, hitBase);
}
