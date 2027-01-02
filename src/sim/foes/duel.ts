import type { BossState } from '../../contracts';
import { BOSS } from '../../data/bosses';
import { DUEL_RULES, duelOf, JAW } from '../../data/duel';
import { damage } from '../combat/damage';
import type { Battle } from '../core/battle';
import { escorts, type HitBase } from './bossTraits';

/** A burst and the same damage split across pellets eat exactly as much steel.
 * The valve takes the full hit. The thicker steel behind it gives less and less. */
export function hullHit(boss: BossState, hit: number, max: number) {
  const d = boss.duel!, valve = boss.attack?.marks[0];
  if (!valve && d.round === JAW.valves.length && !d.rest && !d.dive) return hit;
  if (boss.attack) {
    let remaining = hit;
    for (const mark of boss.attack.marks) {
      const used = Math.min(remaining, mark.need - mark.lit);
      mark.lit += used;
      remaining -= used;
      if (!remaining) break;
    }
  }
  const share = !d.round ? JAW.arriving : valve ? JAW.charging : JAW.recovering;
  const before = d.raw;
  d.raw += hit;
  return max * share * JAW.armour * hit / ((JAW.armour + before) * (JAW.armour + d.raw));
}

export function tickDuel(run: Battle, i: number, home: number, hitBase: HitBase) {
  const { boss, tick, enemies: e } = run.state, b = boss!, d = b.duel!;
  const x = e.x[i]!, move = duelOf(b.boss)!;
  if (move.id !== 'jaw') e.y[i] = home;
  if (b.stunned) b.stunned--;
  if (d.dive) {
    d.dive--;
    const fall = 1 - d.dive / JAW.dive;
    e.y[i] = home + move.drop * fall * fall;
    if (!d.dive) {
      run.emit({ tick, kind: 'boss-attack', attack: move.id, stopped: false, x, y: e.y[i]! });
      if (move.id === 'swarm') escorts(run, i, 'swarmer', DUEL_RULES.swarm);
      if (move.id === 'blizzard') {
        run.bossClock.jamSlot = 0;
        run.bossClock.jamUntil = tick + 1 + DUEL_RULES.freeze;
        run.state.weapons[0]!.targets.length = 0;
      }
      const blow = move.loss ? run.state.maxHp * move.loss : JAW.hit;
      hitBase(run, blow * run.rules.bossDamage, x, 'boss');
      d.rest = JAW.rest;
    }
    return;
  }
  if (d.rest) {
    d.rest--;
    const up = Math.max(0, 1 - Math.max(0, JAW.rest - d.rest - JAW.impact) / JAW.return);
    if (!b.stunned) e.y[i] = home + move.drop * up * up;
    if (d.rest) return;
  }
  if (!b.attack) {
    if (d.round === JAW.valves.length) return;
    const { config } = run.state;
    const scale = config.revision30 ? DUEL_RULES.weapon[config.loadout[0]!] * move.strength * DUEL_RULES.tier[config.gunTier]! *
      (move.id === 'jaw' ? 1 : DUEL_RULES.sustained[config.loadout[0]!] ?? 1) :
      config.revision29 ? JAW.strength[config.loadout[0]!] ?? 1 : 1;
    const need = JAW.valves[d.round++]! * scale;
    d.raw = 0;
    d.tapped = false;
    // In phase two the fans shield the central compressor. Never add a
    // fresh target mid-warning or increase the total damage needed.
    const points = move.id === 'blizzard' && b.second ? [...move.points, DUEL_RULES.core] : move.points;
    b.attack = { id: move.id, tick: 0, warnTicks: JAW.charge, rule: 'all', real: 0, focus: -1,
      marks: points.map(([dx, dy]) => ({ x: x + dx, y: home + dy, radius: JAW.radius,
        need: need / points.length, lit: 0, open: true, gesture: 'tap', path: null })) };
    run.emit({ tick, kind: 'boss-warning', attack: move.id, ticks: JAW.charge });
    return;
  }
  for (const [j, mark] of b.attack.marks.entries()) mark.x = x + (move.points[j] ?? DUEL_RULES.core)[0];
  const stopped = b.attack.marks.every(mark => mark.lit >= mark.need);
  // A burst can break it on the first frame. Finish opening the jaw before the recoil.
  b.attack.tick++;
  if (b.attack.tick < (stopped ? JAW.hold : JAW.charge)) return;
  b.attack = null;
  d.raw = 0;
  if (!stopped) { d.dive = JAW.dive; return; }
  run.blocked++;
  run.emit({ tick, kind: 'boss-attack', attack: move.id, stopped, x, y: e.y[i]! });
  damage(run, 0, i, e.maxHp[i]! * JAW.backfire, true, undefined, true);
  b.stunned = d.rest = JAW.open;
}

export const stormTicks = JAW.valves.length * (JAW.charge + JAW.dive + JAW.rest) + BOSS.arrival;
