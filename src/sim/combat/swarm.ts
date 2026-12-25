import type { WeaponState } from '../../contracts';
import { PROJECTILE_KINDS } from '../../contracts';
import { SWARM, TUNING } from '../../data';
import type { Battle } from '../core/battle';
import { strength } from './damage';
import { launch } from './launch';
import { WALL, type Stats } from './state';
import { seekers, target } from './targeting';

/** What waits in a launcher. Part of `progress`, so a replay knows it. */
export interface Rack {
  /** Oldest first. Each keeps the size and the giants it was loaded with, so a card taken in between changes only the next one. `next` is the place of the missile that leaves next. */
  readonly volleys: { readonly size: number; readonly queens: number; next: number; hunted?: number[] }[];
  /** How many leave at once. */
  batch: number;
  wait: number;
}

/** Damage on its way to each machine, so that no two missiles waste themselves on one that is as good as gone. */
function onTheWay(run: Battle) {
  const { reserve } = run.combat, { projectiles: p, tick } = run.state;
  if (reserve.tick === tick) return reserve.by;
  reserve.tick = tick;
  reserve.by.clear();
  const kinds = PROJECTILE_KINDS, wall = WALL;
  let previous = -1, scale = 0;
  for (let i = 0; i < p.count; i++) {
    const kind = kinds[p.kind[i]!];
    if (p.source[i]! >= wall || !p.target[i] || (kind !== 'missile' && kind !== 'queen')) continue;
    if (p.source[i] !== previous) {
      previous = p.source[i]!;
      scale = strength(run, previous);
    }
    reserve.by.set(p.target[i]!, (reserve.by.get(p.target[i]!) ?? 0) + p.damage[i]! * scale);
  }
  return reserve.by;
}

/** It has arrived or is gone, so nothing counts on it any more. Call before its slot is freed. */
export function arrived(run: Battle, i: number) {
  const { projectiles: p, tick } = run.state, { reserve } = run.combat, id = p.target[i]!;
  if (reserve.tick !== tick || !id || !reserve.by.has(id)) return;
  reserve.by.set(id, Math.max(0, reserve.by.get(id)! - p.damage[i]! * strength(run, p.source[i]!)));
}

/** The most urgent machine that does not have enough coming already. If all have, the most urgent one. */
export function prey(run: Battle, source: number, amount: number): number {
  const { enemies: e } = run.state, by = onTheWay(run), { taken } = run.combat;
  let some = false;
  for (let i = 0; i < e.count; i++) {
    const enough = by.size > 0 && (by.get(e.id[i]!) ?? 0) >= e.hp[i]! + e.shield[i]!;
    taken[i] = Number(enough);
    some ||= enough;
  }
  let i = target(run, seekers, some ? taken : undefined);
  if (i < 0 && some) i = target(run, seekers);
  if (i >= 0) by.set(e.id[i]!, (by.get(e.id[i]!) ?? 0) + amount * strength(run, source));
  return i;
}

function fire(run: Battle, slot: number, w: WeaponState, stats: Stats, rack: Rack) {
  const { enemies: e, aim, projectiles: p } = run.state, main = slot === 0;
  // The giants close every volley, also when the next one is already waiting.
  const volley = rack.volleys[0]!, k = volley.next++, big = k >= volley.size - volley.queens;
  if (volley.next >= volley.size) rack.volleys.shift();
  const amount = stats.damage! * (big ? SWARM.queen.damage : 1);
  let i = -1;
  if (stats.spread) {
    const hunted = volley.hunted ??= [];
    const { taken } = run.combat;
    for (let j = 0; j < e.count; j++) taken[j] = Number(hunted.includes(e.id[j]!));
    i = target(run, seekers, taken);
    if (i < 0) hunted.length = 0;
    else {
      const by = onTheWay(run), id = e.id[i]!;
      by.set(id, (by.get(id) ?? 0) + amount * strength(run, slot));
    }
  }
  if (i < 0) i = prey(run, slot, amount);
  if (i >= 0) volley.hunted?.push(e.id[i]!);
  if (i >= 0 && !w.targets.includes(e.id[i]!)) w.targets.push(e.id[i]!);
  const from = main ? TUNING.gun : TUNING.racks[k % TUNING.racks.length]!;
  let dx = main ? aim.x - from.x : i < 0 ? 0 : e.x[i]! - from.x, dy = main ? aim.y - from.y : i < 0 ? -1 : e.y[i]! - from.y;
  // Something beside him must not send them into the ground.
  if (dy > -1) { dx = 0; dy = -1; }
  const step = (k >> 1) % SWARM.steps / (SWARM.steps - 1);
  const fan = big ? 0 : (k % 2 ? 1 : -1) * (SWARM.near + (SWARM.far - SWARM.near) * step);
  const { count } = p;
  launch(run, slot, big ? 'queen' : 'missile', i, amount, w.rank, from.x, from.y, false, 1, dx - dy * fan, dy + dx * fan);
  // The last one of a volley is marked, for the fireworks of a Legendary launcher.
  if (p.count > count && volley.next >= volley.size) p.size[count] = 1;
  // A card can make this one stronger than `prey` thought.
  const { by } = run.combat.reserve, id = e.id[i]!;
  if (i >= 0 && p.count > count) by.set(id, by.get(id)! + (p.damage[count]! - amount) * strength(run, slot));
}

export function swarm(run: Battle, slot: number, w: WeaponState, stats: Stats, count: number, rate: number) {
  const { racks } = run.combat.progress, rack = racks[slot] ??= { volleys: [], batch: 1, wait: 0 };
  if (w.cooldown > 0) w.cooldown -= rate;
  // It holds its fire until there is something to hunt.
  if (w.cooldown <= 0) {
    if (target(run, seekers) < 0) w.cooldown = 0;
    else {
      if (!rack.volleys.length) rack.wait = 0;
      rack.volleys.push({ size: count, queens: stats.queens ?? 0, next: 0 });
      // A launcher that reloads faster than it empties sends more at once, so nothing piles up.
      rack.batch = Math.ceil(rack.volleys.reduce((sum, v) => sum + v.size - v.next, 0) / SWARM.within);
      w.targets.length = 0;
      w.cooldown += stats.cooldown!;
    }
  }
  if (!rack.volleys.length || --rack.wait > 0) return;
  rack.wait = SWARM.every;
  for (let n = rack.batch; n > 0 && rack.volleys.length; n--) fire(run, slot, w, stats, rack);
}
