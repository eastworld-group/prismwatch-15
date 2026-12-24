import { icicle, POP } from './quirks';
import { TICKS_PER_SECOND } from '../../contracts';
import { COMBAT, TUNING } from '../../data';
import { Q } from '../../data/quirks';
import type { Battle } from '../core/battle';
import { tooHeavy } from '../foes/fall';
import { damage } from './damage';
import { isBoss, type Stats } from './state';
import { atLeast } from './power';

export const BEAM_PERIOD = COMBAT.beamPeriod;
const cyanSlow = 1 - TUNING.fusion.cyan.slow;

export function refreshSlow(run: Battle, i: number) {
  const { tick, enemies: e } = run.state;
  const cryo = tick < e.cryoUntil[i]! ? e.cryoSlow[i]! : 1;
  const cyan = tick < e.cyanUntil[i]! ? cyanSlow : 1;
  // Deep Cold ends on its own clock. A longer weapon slow must survive it.
  const skill = tick < run.combat.progress.clocks.slowEnd! ? 1 - Q.chill : 1;
  const speed = Math.max(0, Math.min(cryo, cyan, skill));
  e.slow[i] = isBoss(run, i) ? (1 + speed) / 2 : tick < e.frozenUntil[i]! ? 0 : speed;
}

export function freeze(run: Battle, source: number, i: number, ticks: number) {
  const { tick, enemies: e } = run.state;
  if (isBoss(run, i) || e.frozenUntil[i]! >= tick + ticks) return;
  const fresh = e.frozenUntil[i]! <= tick;
  e.frozenUntil[i] = tick + ticks;
  if (fresh) icicle(run, i);
  run.combat.burns.thawSource[i] = source;
  refreshSlow(run, i);
}

export function chill(run: Battle, source: number, i: number, stats: Stats, slam = false) {
  const { tick, enemies: e } = run.state;
  if (stats.slow) {
    const speed = 1 - stats.slow;
    if (tick >= e.cryoUntil[i]! || speed <= e.cryoSlow[i]!) {
      e.cryoSlow[i] = speed;
      e.cryoUntil[i] = tick + Math.ceil((stats.slowTicks ?? COMBAT.slowTicks) * run.build.stats['slow-time']);
      refreshSlow(run, i);
    }
  }
  if (stats.freezeEvery && (slam ? !tooHeavy(run, i) : tick % stats.freezeEvery === 0)) freeze(run, source, i, stats.freezeTicks ?? COMBAT.freezeTicks);
}

export function setAlight(run: Battle, source: number, i: number, stats: Stats) {
  const { enemies: e, tick } = run.state;
  const b = run.combat.burns;
  if (!stats.burnDps || (b.burningId[i] === e.id[i] && b.burnUntil[i]! > tick && b.burnDps[i]! > stats.burnDps)) return;
  run.combat.marks.ember[i] = 0;
  b.burningId[i] = e.id[i]!;
  b.burnSource[i] = source;
  b.burnDps[i] = stats.burnDps;
  b.burnUntil[i] = tick + (stats.burnTicks ?? COMBAT.burnTicks);
}

export function expireSlows(run: Battle) {
  const { tick, enemies: e } = run.state;
  const b = run.combat.burns;
  for (let i = 0; i < e.count; i++) {
    if (tick % BEAM_PERIOD === 0 && b.burningId[i] === e.id[i] && b.burnUntil[i]! >= tick) {
      const n = run.deaths.count;
      run.combat.steady = true;
      damage(run, b.burnSource[i]!, i, b.burnDps[i]! * BEAM_PERIOD / TICKS_PER_SECOND, true);
      run.combat.steady = false;
      if (n < run.deaths.count && run.combat.marks.ember[i] === e.id[i]) run.deaths.secondary[n] = POP;
    }
    if (e.slow[i] === 1) continue;
    if (e.cryoUntil[i] === tick || e.frozenUntil[i] === tick || e.cyanUntil[i] === tick || run.combat.progress.clocks.slowEnd === tick) refreshSlow(run, i);
    if (tick && e.frozenUntil[i] === tick) {
      const debt = run.build.hooks.get('thermal-debt');
      if (debt) damage(run, b.thawSource[i]!, i, atLeast(run, debt.params.damage!, b.thawSource[i]!) * debt.copies, true);
    }
  }
}
