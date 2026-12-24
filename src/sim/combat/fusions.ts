import { beamHit, chainEnd } from './quirks';
import type { Colour, FusionColour } from '../../contracts';
import { COMBAT, TUNING } from '../../data';
import type { Battle } from '../core/battle';
import { damage, splash } from './damage';
import { worth } from './power';
import { statsOf, type Stats } from './state';
import { chill, refreshSlow, setAlight } from './statuses';
import { trace } from './rays';
import { ricochet } from './ricochet';
import { definitions } from './targeting';

const { cyan, magenta } = TUNING.fusion;

export function fused(run: Battle, colour: FusionColour) {
  const { skill, fusions } = run.state;
  return fusions.includes(colour) || (skill?.id === 'eclipse' && skill.active > 0);
}

function slow(run: Battle, i: number) {
  run.state.enemies.cyanUntil[i] = run.state.tick + Math.ceil(cyan.slowTicks * run.build.stats['slow-time']);
  refreshSlow(run, i);
}

export function jump(run: Battle, source: number, x: number, y: number, first: number, amount: number,
  jumps: number, range: number, colour: Colour | FusionColour, stats?: Stats) {
  const { grid, combat: { chained } } = run;
  const { enemies: e, tick } = run.state;
  chained.fill(0, 0, e.count);
  if (first >= 0) chained[first] = 1;
  let last = -1;
  for (let n = 0; n < jumps; n++) {
    const count = grid.circle(x, y, range);
    let best = -1, nearest = Infinity;
    for (let j = 0; j < count; j++) {
      const i = grid.matches[j]!;
      if (chained[i]) continue;
      const dx = e.x[i]! - x, dy = e.y[i]! - y;
      const distance = dx * dx + dy * dy;
      if (distance < nearest || (distance === nearest && e.id[i]! < e.id[best]!)) {
        best = i;
        nearest = distance;
      }
    }
    if (best < 0) break;
    last = best;
    chained[best] = 1;
    const from = { x, y };
    x = e.x[best]!;
    y = e.y[best]!;
    run.emit({ tick, kind: 'arc', from, to: { x, y }, rail: false, colour });
    damage(run, source, best, amount, true, colour === 'magenta' ? colour : undefined);
    if (stats) chill(run, source, best, stats);
  }
  if (stats && !source) chainEnd(run, last < 0 ? first : last, last < 0 ? amount / (stats.jumpShare ?? COMBAT.jumpShare) : amount);
}

/** What any weapon's hits can carry. */
function rounds(run: Battle, source: number, i: number, x: number, y: number, base: number) {
  const { hooks, stats } = run.build;
  const ice = hooks.get('ice-rounds')?.params, fire = hooks.get('burn-rounds')?.params, shock = hooks.get('shock-rounds')?.params, burst = hooks.get('blast-rounds')?.params;
  if (ice) chill(run, source, i, ice);
  if (fire) setAlight(run, 0, i, { burnDps: worth(run, fire.share!), burnTicks: fire.ticks! });
  if (shock) jump(run, source, x, y, i, base * shock.share!, shock.jumps!, shock.range!, 'yellow');
  if (burst) splash(run, source, x, y, burst.radius! * stats['splash-radius'], base * burst.share!, 'red', i);
}

export function directHit(run: Battle, source: number, i: number, base: number, stats = statsOf(run, source), alignedHits = 0) {
  const e = run.state.enemies;
  const x = e.x[i]!, y = e.y[i]!;
  damage(run, source, i, base, false);
  chill(run, source, i, stats);
  // A blast leaves its fire on the ground. A blade burns what it cuts, blast or not.
  if (stats.burnDps && (!stats.splash || stats.dps || run.state.weapons[source]?.weapon === 'buzz-blade')) setAlight(run, source, i, stats);
  const cold = fused(run, 'cyan');
  if (cold) slow(run, i);
  if (cold || stats.pierce || stats.fullLine) {
    const reach = stats.fullLine ? TUNING.maxEnemies : Math.max(cold ? 1 : 0, stats.pierce ?? 0);
    const count = alignedHits ? alignedHits - 1 : trace(run, x, y, x - TUNING.gun.x, y - TUNING.gun.y, reach);
    for (let j = 0; j < count; j++) {
      const next = run.combat.line[j + (alignedHits ? 1 : 0)]!;
      if (cold && !j) {
        damage(run, source, next, base * cyan.pierceShare, true, 'cyan');
        slow(run, next);
      }
      if (j < (stats.pierce ?? 0) || stats.fullLine) {
        // Existing pierce upgrades reinforce the first bodies behind the target.
        const boost = stats.fullLine && j < (stats.pierce ?? 0) ? stats.extraPierceShare! : 0;
        damage(run, source, next, base * (1 + boost), true);
        if (stats.fullLine && stats.burnDps) setAlight(run, source, next, stats);
        if (stats.dps) beamHit(run, source, next, base, true);
        chill(run, source, next, stats);
      }
    }
  }
  if (stats.jumps) jump(run, source, x, y, i, base * (stats.jumpShare ?? COMBAT.jumpShare),
    stats.jumps, stats.jumpRange ?? COMBAT.jumpRange, definitions.get(run.state.weapons[source]!.weapon)!.colour, stats);
  if (fused(run, 'magenta')) jump(run, source, x, y, i, base * magenta.damageShare, magenta.jumps, magenta.range, 'magenta');
  rounds(run, source, i, x, y, base);
  ricochet(run, source, i, x, y, base);
}
