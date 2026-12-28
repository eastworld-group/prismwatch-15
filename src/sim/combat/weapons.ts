import { signature } from './signatures';
import { beamHit, openingRate, opposite } from './quirks';
import { TICKS_PER_SECOND, type WeaponDef, type WeaponState } from '../../contracts';
import { BOOST, COMBAT, TUNING } from '../../data';
import type { Battle } from '../core/battle';
import { isJammed } from '../foes/boss';
import { directHit, fused } from './fusions';
import { isFront, sendFronts } from './fronts';
import { edge, trace } from './rays';
import { aftermath, ignite } from './ground';
import { storm } from './legends';
import { launch, launchFromRack, shotDamage } from './launch';
import { raiseBarrier } from './skills';
import { statsOf, type Stats } from './state';
import { BEAM_PERIOD, chill, setAlight } from './statuses';
import { definitions, seekers, target } from './targeting';
import { boosted, tickBoost } from './boosts';
import { swarm } from './swarm';

const { gun } = TUNING;
export { absorb, hitGrowth, onBaseHit, onWaveStart, openingSalvo, tickSkill, useSkill } from './skills';

function strike(run: Battle, slot: number, i: number, amount: number, stats: Stats, bursts = true, alignedHits = 0) {
  const e = run.state.enemies;
  const x = e.x[i]!, y = e.y[i]!;
  directHit(run, slot, i, amount, stats, alignedHits);
  if (bursts) aftermath(run, slot, x, y, i, amount, stats);
}

function instant(run: Battle, slot: number, i: number, stats: Stats, def: WeaponDef, dx: number, dy: number) {
  const { tick, enemies: e } = run.state;
  const amount = shotDamage(run, slot, stats, stats.damage!);
  if (!slot) opposite(run, amount, dx, dy);
  run.emit({ tick, kind: 'fire', slot, weapon: def.id, target: e.id[i] ?? 0 });
  if (def.id === 'arc-coil') {
    run.emit({ tick, kind: 'arc', from: gun, to: { x: e.x[i]!, y: e.y[i]! }, colour: def.colour, rail: false });
    if (stats.stormTicks) storm(run, slot, e.x[i]!, e.y[i]!, amount, stats);
    strike(run, slot, i, amount, stats);
    return;
  }
  if (!dx && !dy) dy = -1;
  const scale = edge(dx, dy);
  const to = { x: gun.x + scale * dx, y: gun.y + scale * dy };
  run.emit({ tick, kind: 'arc', from: gun, to, colour: def.colour, rail: true });
  const count = trace(run, gun.x, gun.y, dx, dy, e.count, true);
  // Each strike may itself trace a cyan pierce.
  const { victims, line } = run.combat;
  for (let j = 0; j < count; j++) victims[j] = line[j]!;
  for (let j = 0; j < count; j++) {
    const victim = victims[j]!;
    if (e.hp[victim]! > 0) strike(run, slot, victim, amount, stats, j < COMBAT.burstsPerShot);
  }
}

function volleyTarget(run: Battle, def: WeaponDef, radius: number, main: boolean, first: number, shot: number) {
  const { enemies: e } = run.state;
  // With no lock, the entire main volley converges on the enemy nearest the aim line.
  if (main && shot && (first < 0 || !e.lit[first])) return first;
  const spread = def.id !== 'popgun' && def.id !== 'buzz-blade' && !isFront(def.id);
  const i = target(run, def, spread ? run.selected : undefined, radius, main);
  if (!spread || !shot || (i >= 0 && (!main || e.lit[i]))) return i;
  run.selected.fill(0, 0, e.count);
  return main ? first : target(run, def, undefined, radius);
}

function volley(run: Battle, slot: number, w: WeaponState, def: WeaponDef, stats: Stats, rate: number) {
  if (def === seekers) {
    const extra = run.build.hooks.get('extra-missiles');
    return swarm(run, slot, w, stats, stats.count! + (extra ? extra.params.count! * extra.copies : 0), rate);
  }
  w.targets.length = 0;
  if (w.cooldown > 0 && (w.cooldown -= rate) > 0) return;
  if (def.id === 'shield-pylon') {
    raiseBarrier(run, stats.barrier!, stats.barrierMax!);
    w.cooldown += stats.cooldown!;
    return;
  }
  const count = stats.count!;
  const radius = (stats.splash ?? 0) * run.build.stats['splash-radius'];
  const { enemies: e, aim } = run.state;
  const main = slot === 0 && (def.id === 'rail-driver' || def.id === 'popgun' || def.id === 'buzz-blade' || isFront(def.id));
  run.selected.fill(0, 0, e.count);
  let first = -1;
  for (let j = 0; j < count; j++) {
    let i = -1;
    if (!main) {
      i = volleyTarget(run, def, radius, main, first, j);
      if (!j) first = i;
      if (i < 0 && !main) break;
      if (i >= 0) {
        run.selected[i] = 1;
        // The next rocket or black hole looks for another crowd.
        if (radius) for (let n = run.grid.circle(e.x[i]!, e.y[i]!, radius) - 1; n >= 0; n--) run.selected[run.grid.matches[n]!] = 1;
        w.targets.push(e.id[i]!);
      }
    }
    const dx = (main ? aim.x : e.x[i]!) - gun.x;
    const dy = (main ? aim.y : e.y[i]!) - gun.y;
    const offset = j - (count - 1) / 2;
    if (def.id === 'popgun') {
      const spacing = offset * 9 / Math.max(1, Math.sqrt(dx * dx + dy * dy));
      launch(run, slot, 'slug', i, stats.damage!, w.rank, gun.x - dy * spacing, gun.y + dx * spacing,
        false, 1, dx, dx || dy ? dy : -1);
    } else if (def.id === 'buzz-blade') {
      const fan = Math.ceil(j / 2) * (j % 2 ? 1 : -1) * COMBAT.bladeSpread;
      launch(run, slot, 'blade', i, stats.damage!, w.rank, gun.x, gun.y, false, 1, dx - dy * fan, dx || dy ? dy + dx * fan : -1);
    } else if (isFront(def.id)) {
      sendFronts(run, slot, w.rank, def.id === 'sonic-horn', i, stats, dx, dy);
      break;
    } else if (def.id === 'rail-driver' || def.id === 'arc-coil') {
      const fan = main ? Math.ceil(j / 2) * (j % 2 ? 1 : -1) * TUNING.lock.halfWidth : 0;
      instant(run, slot, i, stats, def, dx - dy * fan, dy + dx * fan);
    } else if (stats.roll) {
      const fan = Math.ceil(j / 2) * (j % 2 ? 1 : -1) * COMBAT.boulderSpread;
      // Always clearly upward, or a rock thrown at something beside him would roll from side to side for ever.
      const x = dx - dy * fan, y = Math.min(-1, dy + dx * fan, -COMBAT.boulderClimb * Math.abs(x));
      launch(run, slot, 'boulder', i, stats.damage!, w.rank, gun.x, gun.y, false, 1, x, y);
    } else launchFromRack(run, slot, i, stats.damage!, j);
  }
  w.cooldown = main || w.targets.length ? w.cooldown + stats.cooldown! : 0;
}

function beamTarget(run: Battle, slot: number, i: number, stats: Stats, fire: boolean, amount: number, alignedHits = 0) {
  run.selected[i] = 1;
  run.state.weapons[slot]!.targets.push(run.state.enemies.id[i]!);
  if (fire) strike(run, slot, i, amount, stats, run.state.weapons[slot]!.targets.length <= COMBAT.burstsPerShot, alignedHits);
  else {
    chill(run, slot, i, stats);
    if (stats.burnDps) setAlight(run, slot, i, stats);
  }
}

function aimedBeam(run: Battle, w: WeaponState, stats: Stats) {
  const { aim } = run.state;
  const dx = aim.x - gun.x, dy = aim.y - gun.y;
  const through = stats.fullLine || stats.wide ? TUNING.maxEnemies : stats.pierce ?? 0;
  const edgeAt = stats.wide ? stats.wide * COMBAT.giant.grow[w.rank - 1]! : COMBAT.beamEdge;
  const count = trace(run, gun.x, gun.y, dx, dy, 1 + Math.max(through, Number(fused(run, 'cyan'))), true, edgeAt);
  const distance = count > through ? run.combat.entry[through]! : edge(dx, dy);
  w.end!.x = gun.x + dx * distance;
  w.end!.y = gun.y + dy * distance;
  return count;
}

function beam(run: Battle, slot: number, w: WeaponState, def: WeaponDef, stats: Stats, rate: number) {
  const { tick, enemies: e } = run.state;
  const laser = def.id === 'lance-laser';
  const split = run.build.hooks.get('laser-split');
  const count = (stats.beams ?? 1) + (laser && split ? split.params.beams! * split.copies : 0);
  const aimed = laser && slot === 0;
  const { heated } = run.combat.progress, range = def.range + (stats.far ?? 0);
  const hot = laser && tick < run.combat.progress.hotUntil;
  // Off its target a beam cools as fast as it heats, so a short look away costs little.
  const cool = () => { if (laser && !hot) w.ramp = Math.max(0, w.ramp - 1 / stats.rampTicks!); };
  run.selected.fill(0, 0, e.count);
  w.targets.length = 0;
  const wait = run.combat.progress.beamWait;
  // Above a certain speed more than one pulse is due in a tick. They land together, so none is lost.
  const due = wait[slot]! > 0 ? 0 : 1 + Math.floor(-wait[slot]! / BEAM_PERIOD), fire = due > 0;
  wait[slot]! += due * BEAM_PERIOD;
  wait[slot]! -= rate;
  for (let j = 0; j < count; j++) {
    let hits = aimed && !j ? aimedBeam(run, w, stats) : 0;
    if (aimed && !j && !hits) {
      cool();
      continue;
    }
    let i = hits ? run.combat.line[0]! : target(run, def, run.selected, 0, aimed, range);
    // The flame of the main gun stretches to a boss when nobody else is near. Bosses hang higher than a small one reaches.
    if (i < 0 && !j && !slot && def.id === 'scorch-jet' && run.state.boss) {
      const at = e.id.subarray(0, e.count).indexOf(run.state.boss.id);
      if (e.hp[at]! > 0 && e.y[at]! >= 0) i = at;
    }
    if (i < 0) break;
    // A shoulder laser or Splitter lens also cuts the entire ray, including
    // bodies between the muzzle and its chosen target. Keep that target first.
    const extraLine = stats.fullLine && !hits;
    if (extraLine) {
      const { line } = run.combat;
      hits = trace(run, gun.x, gun.y, e.x[i]! - gun.x, e.y[i]! - gun.y, e.count, true, 8);
      const at = line.subarray(0, hits).indexOf(i);
      if (at > 0) {
        line.copyWithin(1, 0, at);
        line[0] = i;
      }
    }
    const id = e.id[i]!;
    if (laser && j === 0) {
      if (id !== heated[slot] && !hot) w.ramp *= Math.min(1, stats.keep!);
      heated[slot] = id;
      w.ramp = Math.min(1, w.ramp + 1 / stats.rampTicks!);
    }
    const ramp = laser ? 1 + w.ramp * (stats.rampMax! - 1) : 1;
    let amount = stats.dps! * ramp * BEAM_PERIOD / TICKS_PER_SECOND;
    if (fire) {
      run.emit({ tick, kind: 'fire', slot, weapon: w.weapon, target: id });
      // Every pulse counts for the cards that wait for the next shot. They land as one hit.
      const pulse = amount;
      amount = 0;
      for (let n = 0; n < due; n++) amount += shotDamage(run, slot, stats, pulse);
    }
    if (fire && stats.groundDps) {
      const { clocks } = run.combat.progress, key = 'inferno' + slot + '/' + j;
      if (tick >= (clocks[key] ?? 0)) {
        ignite(run, slot, e.x[i]!, e.y[i]!, stats.groundRadius! * run.build.stats['splash-radius'], stats.groundDps, stats.groundTicks!);
        clocks[key] = tick + stats.groundEvery!;
      }
    }
    beamTarget(run, slot, i, stats, fire, amount, hits);
    if (fire) {
      beamHit(run, slot, i, amount);
      if (!slot) opposite(run, amount, e.x[i]! - gun.x, e.y[i]! - gun.y);
    }
    for (let k = 1; k < hits && (stats.fullLine || (stats.wide && aimed && !j) || k <= (stats.pierce ?? 0)); k++) {
      const other = run.combat.line[k]!;
      run.selected[other] = 1;
      if (!extraLine) w.targets.push(e.id[other]!);
    }
    if (!stats.cone) continue;
    const ax = e.x[i]! - gun.x, ay = e.y[i]! - gun.y;
    const threshold = (ax * ax + ay * ay) * stats.cone * stats.cone;
    for (let k = 0; k < e.count; k++) {
      if (run.selected[k] || e.hp[k]! <= 0 || e.y[k]! < 0) continue;
      const dx = e.x[k]! - gun.x, dy = e.y[k]! - gun.y;
      const dot = ax * dx + ay * dy, distance = dx * dx + dy * dy;
      if (distance > range * range || dot <= 0 || dot * dot < threshold * distance) continue;
      beamTarget(run, slot, k, stats, fire, amount);
      if (fire) beamHit(run, slot, k, amount);
    }
  }
  if (!w.targets.length && !aimed) cool();
}

export function fireWeapons(run: Battle) {
  tickBoost(run);
  signature(run);
  const { weapons, skill } = run.state;
  const rate = openingRate(run) * run.build.stats['fire-rate'] * (skill?.id === 'overdrive' && skill.active ? run.skill!.params.rate! : 1)
    * (boosted(run, 'overdrive') ? BOOST.rate : 1)
    * (run.state.power.rush ? run.build.hooks.get('power-rush')?.params.rate ?? 1 : 1);
  for (let slot = 0; slot < weapons.length; slot++) {
    if (isJammed(run, slot)) continue;
    const w = weapons[slot]!;
    const def = definitions.get(w.weapon)!;
    const stats = statsOf(run, slot);
    if (stats.dps) {
      run.combat.steady = true;
      beam(run, slot, w, def, stats, rate);
      run.combat.steady = false;
    } else volley(run, slot, w, def, stats, rate);
  }
}
