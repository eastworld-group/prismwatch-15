import type { BossState } from '../../contracts';
import { BOSS } from '../../data/bosses';
import { JAW } from '../../data/duel';
import { damage } from '../combat/damage';
import type { Battle } from '../core/battle';
import type { HitBase } from './bossTraits';

/** A burst and the same damage split across pellets eat exactly as much steel.
 * The valve takes the full hit. The thicker steel behind it gives less and less. */
export function hullHit(boss: BossState, hit: number, max: number) {
  const d = boss.duel!, valve = boss.attack?.marks[0];
  if (!valve && d.round === JAW.valves.length && !d.rest && !d.dive) return hit;
  if (valve) valve.lit = Math.min(valve.need, valve.lit + hit);
  const share = !d.round ? JAW.arriving : valve ? JAW.charging : JAW.recovering;
  const before = d.raw;
  d.raw += hit;
  return max * share * JAW.armour * hit / ((JAW.armour + before) * (JAW.armour + d.raw));
}

export function tickDuel(run: Battle, i: number, home: number, hitBase: HitBase) {
  const { boss, tick, enemies: e } = run.state, b = boss!, d = b.duel!;
  const x = e.x[i]!;
  if (b.stunned) b.stunned--;
  if (d.dive) {
    d.dive--;
    const fall = 1 - d.dive / JAW.dive;
    e.y[i] = home + JAW.drop * fall * fall;
    if (!d.dive) {
      run.emit({ tick, kind: 'boss-attack', attack: 'jaw', stopped: false, x, y: e.y[i]! });
      hitBase(run, JAW.hit * run.rules.bossDamage, x, 'boss');
      d.rest = JAW.rest;
    }
    return;
  }
  if (d.rest) {
    d.rest--;
    const up = Math.max(0, 1 - Math.max(0, JAW.rest - d.rest - JAW.impact) / JAW.return);
    if (!b.stunned) e.y[i] = home + JAW.drop * up * up;
    if (d.rest) return;
  }
  if (!b.attack) {
    if (d.round === JAW.valves.length) return;
    const { config } = run.state;
    const scale = config.revision29 ? JAW.strength[config.loadout[0]!] ?? 1 : 1;
    const need = JAW.valves[d.round++]! * scale;
    d.raw = 0;
    d.tapped = false;
    b.attack = { id: 'jaw', tick: 0, warnTicks: JAW.charge, rule: 'all', real: 0, focus: -1,
      marks: [{ x: x + JAW.x, y: home + JAW.y, radius: JAW.radius, need, lit: 0, open: true, gesture: 'tap', path: null }] };
    run.emit({ tick, kind: 'boss-warning', attack: 'jaw', ticks: JAW.charge });
    return;
  }
  const valve = b.attack.marks[0]!;
  valve.x = x + JAW.x;
  const stopped = valve.lit >= valve.need;
  // A burst can break it on the first frame. Finish opening the jaw before the recoil.
  b.attack.tick++;
  if (b.attack.tick < (stopped ? JAW.hold : JAW.charge)) return;
  b.attack = null;
  d.raw = 0;
  if (!stopped) { d.dive = JAW.dive; return; }
  run.blocked++;
  run.emit({ tick, kind: 'boss-attack', attack: 'jaw', stopped, x, y: e.y[i]! });
  damage(run, 0, i, e.maxHp[i]! * JAW.backfire, true, undefined, true);
  b.stunned = d.rest = JAW.open;
}

export const stormTicks = JAW.valves.length * (JAW.charge + JAW.dive + JAW.rest) + BOSS.arrival;
