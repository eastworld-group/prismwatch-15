import { AEGIS, MYTHIC } from '../../data/mythic';
import { cityHit, finishSkill, hardened, protect, repaired, skillQuirk, skillRate } from './quirks';
import { gripOn } from '../foes/fall';
import { FIELD_W } from '../../contracts';
import { COMBAT, POWER, SUMMIT, TUNING } from '../../data';
import type { Battle } from '../core/battle';
import { damage } from './damage';
import { lift } from './fronts';
import { aftermath } from './ground';
import { salvo } from './launch';
import { atLeast, dropSkill } from './power';
import { isBoss, statsOf } from './state';
import { freeze } from './statuses';
import { definitions, seekers, target } from './targeting';

const pylon = definitions.get('shield-pylon')!;

export function raiseBarrier(run: Battle, hp: number, max: number) {
  const barrier = run.state.barrier ??= { hp: 0, maxHp: 0 };
  barrier.maxHp = Math.max(barrier.maxHp, max + run.combat.progress.temporaryHp);
  barrier.hp = Math.min(barrier.maxHp, barrier.hp + hp);
}

function burst(run: Battle, broken: boolean) {
  const { state: s, combat: { progress } } = run;
  const bulwark = s.skill?.id === 'bulwark' && (s.skill.active > 0 || !broken);
  const slot = broken ? s.weapons.findIndex(w => w.weapon === pylon.id) : -1;
  if (slot < 0 && !bulwark) return;
  const stats = slot >= 0 ? statsOf(run, slot) : run.skill!.params;
  const amount = (slot >= 0 ? stats.burst! : 0) + (bulwark ? run.skill!.params.burst! : 0);
  progress.temporaryHp = 0;
  if (bulwark) s.skill!.active = 0;
  if (!amount) return;
  // Contact can occur after movement or removal, outside the usual grid window.
  run.grid.rebuild();
  const radius = (pylon.range + (stats.splash ?? 0)) * run.build.stats['splash-radius'];
  aftermath(run, Math.max(slot, 0), TUNING.gun.x, TUNING.gun.y, -1, amount, stats, radius);
}

/** How much harder a hit on the city is on this stage. Not for bombs: they take a share of the city, which has grown already. */
export const hitGrowth = (run: Battle) => 1 + TUNING.hitGrowth.step * Math.max(0, (run.state.config.revision25 && run.state.config.ascension ? SUMMIT.stage : run.state.config.stage) - TUNING.hitGrowth.from);

/** What is left of a hit after the barrier. The barrier feels the full strength of late hits, or it would swallow whole waves. */
export function absorb(run: Battle, amount: number, x: number): number {
  const { state: s, combat: { progress } } = run;
  amount = hardened(run, amount);
  const b = s.barrier;
  if (!b || amount <= 0) return protect(run, amount, x);
  const blocked = Math.min(b.hp, amount);
  b.hp -= blocked;
  const temporary = Math.min(progress.temporaryHp, blocked);
  progress.temporaryHp -= temporary;
  b.maxHp -= temporary;
  run.emit({ tick: s.tick, kind: 'barrier', amount: blocked, broke: !b.hp, x });
  if (!b.hp) {
    s.barrier = null;
    burst(run, true);
  }
  return protect(run, amount - blocked, x);
}

/** Repairs the city. Some stages allow almost none. */
export function mend(run: Battle, amount: number) {
  const s = run.state;
  const before = s.hp;
  s.hp = Math.min(s.maxHp, s.hp + amount * run.rules.mend);
  repaired(run, before);
}

export function onBaseHit(run: Battle) {
  const { state: s, combat: { progress }, build: { hooks } } = run;
  cityHit(run);
  const heart = hooks.get('spare-heart');
  if (s.hp <= 0 && heart && progress.saves.length < heart.copies) {
    // The strongest first.
    const left = heart.each.map((_, i) => i).filter(i => !progress.saves.includes(i));
    const next = left.reduce((a, b) => heart.each[b]!.hp! > heart.each[a]!.hp! ? b : a);
    progress.saves.push(next);
    s.hp = Math.min(s.maxHp, heart.each[next]!.hp!);
  }
  const weld = hooks.get('emergency-weld');
  if (weld && progress.weldedWave !== s.wave && s.hp > 0) {
    progress.weldedWave = s.wave;
    mend(run, weld.params.heal!);
  }
  const repulse = hooks.get('repulse')?.params;
  if (repulse && s.tick >= run.repulseReady) {
    run.repulseReady = s.tick + repulse.cooldown!;
    for (let i = 0; i < s.enemies.count; i++) if (!isBoss(run, i)) {
      const push = repulse.distance! * gripOn(run, i);
      s.enemies.y[i]! -= push;
      s.enemies.held[i]! += push;
    }
  }
  hooks.get('counterweight')?.each.forEach((counter, own) => {
    if (s.tick < (progress.counterReady[own] ?? 0)) return;
    progress.counterReady[own] = s.tick + counter.cooldown!;
    salvo(run, counter.missiles!, atLeast(run, counter.damage!));
  });
}

export function onWaveStart(run: Battle) {
  const { state: s, combat: { progress } } = run;
  if (progress.wave === s.wave) return;
  progress.wave = s.wave;
  progress.opening = run.build.hooks.has('opening-salvo');
  const guard = run.build.hooks.get('guard')?.params;
  if (guard) raiseBarrier(run, s.maxHp * guard.share!, s.maxHp * guard.share!);
  const wave = run.skill?.params.wave;
  if (wave) raiseBarrier(run, wave, wave);
  const tier = s.config.armourAegis;
  if (tier && s.wave % TUNING.waves === 0) {
    const shield = Math.round(s.maxHp * (tier === MYTHIC ? AEGIS.mythic : AEGIS.legendary));
    raiseBarrier(run, shield, shield);
  }
}

/** Waits for the first machine that a missile can see. Some waves begin with silence. */
export function openingSalvo(run: Battle) {
  const { progress } = run.combat, opening = run.build.hooks.get('opening-salvo');
  if (!progress.opening || !opening || target(run, seekers) < 0) return;
  progress.opening = false;
  salvo(run, opening.params.missiles!, atLeast(run, opening.params.damage!));
}

/** Everything hangs lighter for a moment and is lifted back up. */
function tide(run: Battle) {
  const { enemies: e } = run.state, p = run.skill!.params;
  for (let i = 0; i < e.count; i++) {
    if (e.y[i]! < 0) continue;
    damage(run, 0, i, p.damage!, true);
    if (e.hp[i]! > 0) lift(run, i, p.push!);
  }
  run.grid.rebuild();
}

function cooldown(run: Battle) {
  return Math.ceil(run.skill!.cooldown / run.build.stats['skill-rate']);
}

export function useSkill(run: Battle, at: { readonly x?: number; readonly y?: number } = {}) {
  const { state: s, combat: { progress } } = run;
  const { skill, enemies: e } = s;
  if (s.phase !== 'combat' || !skill || !run.skill || !skill.uses) return;
  const p = run.skill.params;
  if (skill.uses === skill.usesMax) skill.cooldown = skill.cooldownMax = cooldown(run);
  skill.uses--;
  progress.clocks['skill'] = s.tick;
  skill.active += p.ticks ?? 0;
  const x = Math.min(FIELD_W, Math.max(0, Math.round(at.x ?? FIELD_W / 2))), y = Math.min(TUNING.baseLine, Math.max(0, Math.round(at.y ?? TUNING.baseLine / 2)));
  run.emit({ tick: s.tick, kind: 'skill', skill: skill.id, x, y, radius: POWER.drop.radius });
  dropSkill(run, x, y);
  skillQuirk(run, x, y);
  switch (skill.id) {
    case 'barrage':
      salvo(run, p.missiles!, p.damage!, false, 1, true);
      for (let i = 1; i < p.salvos!; i++) progress.salvos.push(s.tick + i * COMBAT.salvoDelay);
      break;
    case 'swarm':
      salvo(run, p.drones!, p.damage!, true, p.lives!);
      break;
    case 'deep-freeze':
      for (let i = 0; i < e.count; i++) {
        if (e.y[i]! < 0 || isBoss(run, i)) continue;
        freeze(run, 0, i, skill.active);
        if (p.damage) damage(run, 0, i, p.damage, true);
      }
      break;
    case 'bulwark': {
      const b = s.barrier ??= { hp: 0, maxHp: 0 };
      b.hp += p.hp!;
      b.maxHp += p.hp!;
      progress.temporaryHp += p.hp!;
      break;
    }
    case 'moonrise':
      tide(run);
      for (let i = 1; i < p.tides!; i++) progress.salvos.push(s.tick + i * COMBAT.salvoDelay);
      break;
    // Overdrive and Eclipse are read live by weapons, damage and fusions.
  }
}

// Called after damage on each combat tick. A duration includes the activation tick.
export function tickSkill(run: Battle) {
  const { state: s, combat: { progress } } = run;
  const skill = s.skill;
  if (!skill || !run.skill) return;
  const p = run.skill.params;
  const max = cooldown(run);
  if (skill.cooldownMax !== max) {
    skill.cooldown = Math.ceil(skill.cooldown * max / skill.cooldownMax);
    skill.cooldownMax = max;
  }
  if (skill.uses < skill.usesMax && (skill.cooldown -= skillRate(run)) <= 0) {
    skill.uses++;
    skill.cooldown = skill.uses < skill.usesMax ? max : 0;
  }
  while (progress.salvos.length && s.tick + 1 >= progress.salvos[0]!) {
    progress.salvos.shift();
    if (skill.id === 'moonrise') { tide(run); continue; }
    salvo(run, p.missiles!, p.damage!, false, 1, true);
  }
  if (skill.active && !--skill.active && skill.id === 'bulwark') {
    if (s.barrier) {
      s.barrier.hp -= progress.temporaryHp;
      s.barrier.maxHp -= progress.temporaryHp;
      if (!s.barrier.hp) s.barrier = null;
    }
    // The timed burst is independent of any permanent pylon charge.
    burst(run, false);
  }
  finishSkill(run);
}
