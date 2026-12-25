import type { OrderState, RunResult, Save } from '../contracts';
import { ACHIEVEMENTS, ECONOMY, ORDERS, PROGRESSION, WEAPONS } from '../data';
import { arsenal, outfit } from './config';
import { ranks, tierOf } from './items';
import { hasFeature, type Draft } from './progression';

export const waveReached = (r: RunResult): number => r.cashOutWave ?? r.wavesCleared + (r.won ? 0 : 1);

export function countRun(r: RunResult): Record<string, number> {
  const counts: Record<string, number> = {
    runs: 1, wins: Number(r.won), kills: r.kills, elites: r.elites, bosses: r.bosses.length, blocked: r.blocked,
    waves: r.wavesCleared, fusions: r.fusions.length, cards: r.cards.length, healthy: Number(r.won && r.hp > PROGRESSION.healthyAbove),
    endlessWave: r.config.endless ? waveReached(r) : 0,
  };
  for (const { id, colour } of WEAPONS) {
    const damage = r.damageByWeapon[id];
    if (!damage) continue;
    counts[`damage:${id}`] = Math.round(damage);
    const key = `damage:${colour}`;
    counts[key] = (counts[key] ?? 0) + Math.round(damage);
  }
  return counts;
}

export function achievementCount(s: Save, count: string): number {
  switch (count) {
    case 'stages': return s.stagesWon.length;
    case 'heroes': return Object.keys(s.heroes).length;
    case 'heroRanks': return ranks(s);
    case 'slotMax': return Math.max(...Object.values(s.levels));
    case 'tierMax': return Math.max(0, ...Object.keys(s.bag).map(key => tierOf(key as keyof Save['bag'])));
    case 'endless': return s.bestEndless;
    case 'ascension': return s.ascensionBest;
    default: return s.counts[count] ?? 0;
  }
}

export function payAchievements(s: Draft) {
  const done = ACHIEVEMENTS.filter(a => !s.achievements.includes(a.id) && achievementCount(s, a.count) >= a.need);
  if (done.length) {
    s.achievements = [...s.achievements, ...done.map(a => a.id)];
    s.coins += done.reduce((sum, a) => sum + a.coins, 0);
  }
  return done;
}

/** Missions pay by how far he is, like the runs do. */
export const orderPay = (s: Save, coins: number) => 5 * Math.round(coins * (1 + ECONOMY.perStage * (Math.max(1, ...s.stagesWon) - 1)) / 5);
export const orderById = new Map(ORDERS.map(o => [o.id, o]));

const colourOf = new Map(WEAPONS.map(w => [w.id, w.colour]));
export function fillOrders(s: Draft, previous: readonly OrderState[] = []) {
  if (!hasFeature(s, 'orders')) { s.orders = []; return; }
  const { loadout } = arsenal(outfit(s));
  // Two colours make one mix, three make all three.
  const mixes = [0, 0, 1, 3][new Set(loadout.map(id => colourOf.get(id))).size]!;
  const available = new Set(ORDERS.filter(d => (d.count !== 'fusions' || (d.oneRun ? d.need : 1) <= mixes) && (!d.weapon || loadout.includes(d.weapon)) && (!d.stage || s.stagesWon.includes(d.stage))).map(d => d.id));
  // Progress survives a change of gear. Fill a vacated place with a mission
  // any outfit can do, so another swap cannot cycle through replacements.
  const orders = s.orders.filter((o, i) => s.orders.findIndex(other => other.id === o.id) === i
    && (o.progress > 0 || available.has(o.id))).slice(0, PROGRESSION.activeMissions);
  let replaced = s.orders.length - orders.length;
  for (const order of orders) available.delete(order.id);
  for (const o of previous) available.delete(o.id);
  for (let i = 0; orders.length < PROGRESSION.activeMissions && i < ORDERS.length; i++) {
    const d = ORDERS[(s.ordersDone + i) % ORDERS.length]!;
    if (replaced && (d.weapon || d.count === 'fusions')) continue;
    if (!available.delete(d.id)) continue;
    orders.push({ id: d.id, progress: 0 });
    if (replaced) replaced--;
  }
  s.orders = orders;
}
