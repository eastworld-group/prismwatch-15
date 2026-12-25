import { FIELD_W } from '../../contracts';
import { TUNING } from '../../data';
import { PATTERN as P } from '../../data/signatures';
import type { Battle } from '../core/battle';
import { isJammed } from '../foes/boss';
import { damage } from './damage';
import { drawIn } from './ground';
import { worth } from './power';
import { trace } from './rays';
import { raiseBarrier } from './skills';
import { statsOf } from './state';
import { freeze } from './statuses';
import { radiusOf, shut } from './targeting';

/** Prefer the player's lock. Bram always guards the front. A fired shot keeps its position
 * even if the machine dies, so its follow-up can catch the next row. */
function anchor(run: Battle) {
  const { enemies: e, config, boss } = run.state;
  let best = -1;
  for (let i = 0; i < e.count; i++) {
    if (e.hp[i]! <= 0 || e.y[i]! < 0 || shut(e, i) || (boss && e.id[i] === boss.id && boss.trait.shut)) continue;
    const locked = best < 0 || config.robot === 'bram' ? 0 : e.lit[i]! - e.lit[best]!;
    if (best < 0 || locked > 0 || (!locked && e.y[i]! > e.y[best]!)) best = i;
  }
  return best;
}

export function signature(run: Battle) {
  const { config: { robot: set, gunTier }, enemies: e, tick, wave } = run.state;
  if (gunTier < P.from || set === 'rusty' || isJammed(run, 0)) return;
  const c = run.combat.progress.clocks;
  const finish = c.echoWave === wave && c.echoAt !== undefined;
  if (tick < (finish ? c.echoAt! : c.patternAt ?? 0)) return;
  const first = finish ? -1 : anchor(run);
  if (!finish && first < 0) return;
  if (finish) delete c.echoAt;
  else {
    c.patternAt = tick + P.every;
    c.echoX = e.x[first]!;
    c.echoY = e.y[first]!;
    if (gunTier >= P.finish) { c.echoAt = tick + P.delay; c.echoWave = wave; }
  }
  const x = c.echoX!, y = c.echoY!, amount = worth(run, P.seconds[Number(finish)]!);
  const hit = new Set<number>();
  const strike = (i: number) => {
    if (hit.has(i) || hit.size >= P.cap || e.hp[i]! <= 0) return;
    hit.add(i);
    if (set === 'isla' && !finish) freeze(run, 0, i, P.freeze);
    damage(run, 0, i, amount, true);
  };
  const line = (fromX: number, fromY: number, toX: number, toY: number, pierce = true) => {
    run.emit({ tick, kind: 'signature', set, finish, fromX, fromY, x: toX, y: toY, radius: 0 });
    if (!pierce) return;
    const n = trace(run, fromX, fromY, toX - fromX, toY - fromY, P.cap, true, P.width);
    for (let j = 0; j < n; j++) if (run.combat.entry[j]! <= 1) strike(run.combat.line[j]!);
  };
  const ring = (cx: number, radius: number) => {
    run.emit({ tick, kind: 'signature', set, finish, fromX: cx, fromY: y, x: cx, y, radius });
    if (!finish) strike(first);
    for (let i = 0; i < e.count && hit.size < P.cap; i++) {
      const dx = e.x[i]! - cx, dy = e.y[i]! - y, r = radius + radiusOf(e, i);
      if (e.y[i]! >= 0 && dx * dx + dy * dy <= r * r) strike(i);
    }
  };
  switch (set) {
    case 'rook':
      for (const dx of finish ? [-P.flank, P.flank] : [0]) {
        const at = Math.max(0, Math.min(FIELD_W, x + dx));
        line(at, 0, at, y, false);
        ring(at, P.shell);
      }
      break;
    case 'juno': {
      const sx = finish ? FIELD_W : 0, sy = TUNING.gun.y;
      const dx = x - sx, dy = Math.min(-1, y - sy);
      const k = Math.min(sy / -dy, FIELD_W / Math.abs(dx));
      line(sx, sy, sx + k * dx, sy + k * dy);
      break;
    }
    case 'nix':
      if (finish) line(x, 0, x, TUNING.baseLine);
      else line(0, y, FIELD_W, y);
      break;
    case 'bram':
      if (finish) { line(FIELD_W, y, 0, y); raiseBarrier(run, P.mend, P.max); }
      else line(0, y, FIELD_W, y);
      break;
    case 'isla':
      if (finish) for (const slope of [-P.fan, 0, P.fan]) line(x, y, x + y * slope, 0);
      else ring(x, P.ice);
      break;
    case 'cosmo':
      if (!finish) drawIn(run, 0, x, y, P.well, P.pull, statsOf(run, 0));
      ring(x, finish ? P.nova : P.well);
      break;
    case 'hive': {
      let px: number = TUNING.gun.x, py: number = TUNING.gun.y, next = first;
      if (finish) {
        for (let j = c.links! - 1; j >= 0; j--) {
          const i = e.id.indexOf(c['link' + j]!, 0);
          if (i < 0 || i >= e.count || e.hp[i]! <= 0) continue;
          line(px, py, e.x[i]!, e.y[i]!, false);
          strike(i);
          px = e.x[i]!; py = e.y[i]!;
        }
        break;
      }
      c.links = 0;
      while (next >= 0 && c.links < P.chain) {
        c['link' + c.links++] = e.id[next]!;
        line(px, py, e.x[next]!, e.y[next]!, false);
        px = e.x[next]!; py = e.y[next]!;
        strike(next);
        next = -1;
        let best = P.link * P.link;
        for (let i = 0; i < e.count; i++) {
          if (hit.has(i) || e.hp[i]! <= 0 || e.y[i]! < 0) continue;
          const dx = e.x[i]! - px, dy = e.y[i]! - py, d = dx * dx + dy * dy;
          if (d < best) { next = i; best = d; }
        }
      }
    }
  }
}
