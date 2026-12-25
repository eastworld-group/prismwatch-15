import { AEGIS, MYTHIC } from '../../data/mythic';
import { FIELD_W } from '../../contracts';
import { TUNING } from '../../data';
import { EVOLUTION as V, PATTERN as P } from '../../data/signatures';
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

// The first barrel tags the lead machine. The second covers two lanes.
// A crafted gun keeps both. Mythic returns through the original paths,
// so replacements can be hit even after a marked machine dies.
function tracers(run: Battle) {
  const { config: { gunTier, robot: set, gunBuild = 0 }, tick, wave, enemies: e } = run.state;
  if (set === 'rusty' || gunTier < P.tracer || isJammed(run, 0)) return;
  const c = run.combat.progress.clocks;
  if (c.backAt !== undefined && tick >= c.backAt) {
    delete c.backAt;
    if (c.markWave === wave) {
      const hit = new Set<number>();
      for (let n = 0; n < c.markCount!; n++) {
        const fromX = c['markX' + n]!, fromY = c['markY' + n]!, x = c['barrel' + n]!, y = TUNING.gun.y;
        run.emit({ tick, kind: 'tracer', set, fromX, fromY, x, y, back: true });
        const count = trace(run, fromX, fromY, x - fromX, y - fromY, P.tracerCap, true, P.returnWidth);
        for (let j = 0; j < count && hit.size < P.tracerCap; j++) {
          const i = run.combat.line[j]!;
          if (hit.has(i) || run.combat.entry[j]! > 1) continue;
          hit.add(i);
          damage(run, 0, i, worth(run, P.returnSeconds), true);
        }
      }
    }
  }
  if (!e.count || tick < (c.markAt ?? P.markDelay)) return;
  const first = anchor(run);
  if (first < 0) return;
  c.markAt = tick + (run.build.quickCycle ? P.quickCycle : P.every);
  const targets = [first], count = gunBuild + 1;
  while (targets.length < count) {
    let best = -1;
    for (let i = 0; i < e.count; i++) {
      if (e.hp[i]! <= 0 || e.y[i]! < 0 || targets.includes(i) || shut(e, i)) continue;
      if (best < 0 || e.y[i]! > e.y[best]!) best = i;
    }
    if (best < 0) break;
    targets.push(best);
  }
  if (gunTier >= P.returnAt) {
    c.backAt = tick + P.travel;
    c.markWave = wave;
    c.markCount = targets.length;
  }
  targets.forEach((i, n) => {
    const fromX = TUNING.gun.x + (n - (targets.length - 1) / 2) * P.wing;
    const x = e.x[i]!, y = e.y[i]!;
    if (gunTier >= P.returnAt) {
      c['markX' + n] = x;
      c['markY' + n] = y;
      c['barrel' + n] = fromX;
    }
    run.emit({ tick, kind: 'tracer', set, fromX, fromY: TUNING.gun.y, x, y, back: false });
    damage(run, 0, i, worth(run, P.markSeconds), true);
  });
  if (!run.state.config.revision18 || gunTier < P.legendary) return;
  // A second set of trajectories shares one budget and never retags the front.
  const used = new Set(targets);
  const relay = (i: number, fromX: number, fromY: number) => {
    used.add(i);
    run.emit({ tick, kind: 'tracer', set, fromX, fromY, x: e.x[i]!, y: e.y[i]!, back: false, relay: true });
    damage(run, 0, i, worth(run, P.relaySeconds), true);
  };
  const eligible = (i: number) => !used.has(i) && e.hp[i]! > 0 && e.y[i]! >= 0 && !shut(e, i)
    && !(run.state.boss?.id === e.id[i] && run.state.boss?.trait.shut);
  if (gunBuild === 0) {
    const x = e.x[first]!, y = e.y[first]!;
    run.emit({ tick, kind: 'tracer', set, fromX: x, fromY: y, x, y: 0, back: false, relay: true });
    const count = trace(run, x, y, 0, -y, P.relayCap + 1, true, P.relayWidth);
    for (let j = 0; j < count && used.size < targets.length + P.relayCap; j++) {
      const i = run.combat.line[j]!;
      if (!eligible(i) || e.y[i]! > y) continue;
      used.add(i);
      damage(run, 0, i, worth(run, P.relaySeconds), true);
    }
  } else if (gunBuild === 1) {
    for (const from of targets) {
      let best = -1, distance = P.relayRange * P.relayRange;
      for (let i = 0; i < e.count; i++) {
        if (!eligible(i)) continue;
        const dx = e.x[i]! - e.x[from]!, dy = e.y[i]! - e.y[from]!, d = dx * dx + dy * dy;
        if (d <= distance) { best = i; distance = d; }
      }
      if (best >= 0) relay(best, e.x[from]!, e.y[from]!);
    }
  } else {
    let best = -1;
    for (let i = 0; i < e.count; i++) if (eligible(i) && (best < 0 || e.hp[i]! > e.hp[best]!)) best = i;
    if (best >= 0) relay(best, e.x[best]!, 0);
  }
}

export function signature(run: Battle) {
  tracers(run);
  const { config: { robot: set, gunTier }, enemies: e, tick, wave } = run.state;
  if (gunTier < P.from || set === 'rusty' || isJammed(run, 0)) return;
  const c = run.combat.progress.clocks;
  const finish = c.echoWave === wave && c.echoAt !== undefined;
  if (tick < (finish ? c.echoAt! : c.patternAt ?? 0)) return;
  const first = finish ? -1 : anchor(run);
  if (!finish && first < 0) return;
  if (finish) delete c.echoAt;
  else {
    c.patternAt = tick + (run.build.quickCycle ? P.quickCycle : P.every);
    c.echoId = e.id[first]!;
    c.echoX = e.x[first]!;
    c.echoY = e.y[first]!;
    if (gunTier >= P.finish) { c.echoAt = tick + P.delay; c.echoWave = wave; }
  }
  // The second beat tracks a moving boss instead of missing the old position.
  const follow = finish && run.state.boss?.id === c.echoId ? e.id.indexOf(c.echoId!) : -1;
  const x = follow >= 0 ? e.x[follow]! : c.echoX!, y = follow >= 0 ? e.y[follow]! : c.echoY!, amount = worth(run, P.seconds[Number(finish)]!);
  const { revision17, gunBuild = 0 } = run.state.config;
  const special = revision17 && finish;
  const crown = special && gunTier >= P.returnAt && (c.crown = ((c.crown ?? 0) + 1) % V.interval) === 0;
  const hit = new Set<number>();
  const strike = (i: number) => {
    if (hit.has(i) || hit.size >= P.cap || e.hp[i]! <= 0) return;
    hit.add(i);
    if (set === 'isla' && (!finish || (special && gunBuild === 1))) freeze(run, 0, i, P.freeze);
    damage(run, 0, i, amount + (crown ? worth(run, V.bonus) : 0), true);
  };
  const line = (fromX: number, fromY: number, toX: number, toY: number, pierce = true) => {
    run.emit({ tick, kind: 'signature', set, finish, fromX, fromY, x: toX, y: toY, radius: 0 });
    if (!pierce) return;
    const n = trace(run, fromX, fromY, toX - fromX, toY - fromY, P.cap, true, P.width);
    for (let j = 0; j < n; j++) if (run.combat.entry[j]! <= 1) strike(run.combat.line[j]!);
  };
  const ring = (cx: number, radius: number, cy = y, halo = false) => {
    run.emit({ tick, kind: 'signature', set, finish, fromX: cx, fromY: cy, x: cx, y: cy, radius, ...(halo && { crown: true }) });
    if (!finish) strike(first);
    for (let i = 0; i < e.count && hit.size < P.cap; i++) {
      const dx = e.x[i]! - cx, dy = e.y[i]! - cy, r = radius + radiusOf(e, i);
      if (e.y[i]! >= 0 && dx * dx + dy * dy <= r * r) strike(i);
    }
  };
  // All overlapping strokes share the original hit budget. The crown adds
  // reach and a bounded damage pulse, never a second hit on the same enemy.
  const attack = () => {
    if (!finish && run.state.config.revision20) {
      const left = Math.max(0, x - P.flank), right = Math.min(FIELD_W, x + P.flank);
      const wall = (sx: number) => line(sx, TUNING.gun.y, x, y);
      const pull = (radius: number) => drawIn(run, 0, x, y, radius, P.pull, statsOf(run, 0));
      // Reserve the lock even when a piercing stroke passes through five scouts first.
      if (set !== 'hive') strike(first);
      switch (`${set}-${gunBuild}`) {
        case 'rook-1': line(x, TUNING.gun.y, x, 0); ring(x, P.shell); return;
        case 'rook-2': ring(left, P.shell); ring(right, P.shell); return;
        case 'juno-1':
          wall(TUNING.gun.x);
          for (const side of [-1, 1]) {
            const rise = Math.min(y, (side < 0 ? x : FIELD_W - x) / P.fan);
            if (rise > 0) line(x, y, x + side * rise * P.fan, y - rise);
          }
          return;
        case 'juno-2': line(x < FIELD_W / 2 ? FIELD_W : 0, 0, x, y); ring(x, V.orbit); return;
        case 'nix-1': pull(V.crown); ring(x, V.crown); return;
        case 'nix-2': pull(V.bloom); ring(x, P.well); line(0, y, FIELD_W, y); return;
        case 'isla-1': line(x, 0, x, TUNING.baseLine); return;
        case 'isla-2': wall(left); wall(right); ring(x, P.ice); return;
        case 'bram-0': line(0, y, FIELD_W, y); ring(x, P.well); return;
        case 'bram-1': wall(0); wall(FIELD_W); return;
        case 'bram-2': line(0, y, FIELD_W, y); line(x, TUNING.baseLine, x, 0); return;
        case 'cosmo-1': ring(x, P.nova); line(FIELD_W, y, 0, y); return;
        case 'cosmo-2': pull(P.nova); ring(left, V.orbit); ring(right, V.orbit); return;
      }
    }
    if (special) {
      const clampX = (n: number) => Math.max(0, Math.min(FIELD_W, n));
      const clampY = (n: number) => Math.max(0, Math.min(TUNING.baseLine, n));
      const split = (from: number) => line(from, TUNING.gun.y, x, y);
      const fan = (slopes: number[]) => {
        for (const slope of slopes) {
          const reach = slope ? Math.min(y, (slope > 0 ? FIELD_W - x : x) / Math.abs(slope)) : y;
          line(x, y, x + reach * slope, y - reach);
        }
      };
      switch (set) {
        case 'rook':
          if (gunBuild === 1) { line(0, y, FIELD_W, y); ring(x, P.shell); return; }
          if (gunBuild === 2) {
            for (const dy of [0, V.rise, V.rise * 2]) if (y >= dy) ring(x, P.shell, y - dy);
            return;
          }
          break;
        case 'juno':
          if (gunBuild === 1) { ring(x, V.bloom); fan([-P.fan, P.fan]); return; }
          if (gunBuild === 2) { split(0); split(FIELD_W); return; }
          break;
        case 'nix':
          if (gunBuild === 1) {
            drawIn(run, 0, x, y, V.bloom, P.pull, statsOf(run, 0));
            ring(x, V.bloom);
            return;
          }
          if (gunBuild === 2) {
            for (const side of [-1, 1]) {
              const left = Math.min(V.reach, x, side === 1 ? y : TUNING.baseLine - y);
              const right = Math.min(V.reach, FIELD_W - x, side === 1 ? TUNING.baseLine - y : y);
              line(x - left, y - side * left, x + right, y + side * right);
            }
            return;
          }
          break;
        case 'hive': {
          if (gunBuild === 1) break;
          const targets: number[] = [];
          for (let j = 0; j < c.links!; j++) {
            const i = e.id.indexOf(c['link' + j]!);
            if (i >= 0 && i < e.count && e.hp[i]! > 0 && e.y[i]! >= 0) targets.push(i);
          }
          const lead = anchor(run);
          if (!targets.length && lead >= 0) targets.push(lead);
          const count = Math.min(targets.length, gunBuild === 0 ? V.pods : P.chain);
          for (let j = 0; j < count; j++) {
            const i = targets[j]!, tx = e.x[i]!, ty = e.y[i]!;
            if (gunBuild === 0) line(j % 2 ? FIELD_W : 0, TUNING.gun.y, tx, ty, false);
            else line(tx, 0, tx, ty, false);
            strike(i);
          }
          return;
        }
        case 'isla':
          if (gunBuild === 1) { ring(x, V.frost); return; }
          if (gunBuild === 2) { fan([-P.fan, -V.spread, 0, V.spread, P.fan]); return; }
          break;
        case 'bram':
          if (gunBuild === 0) break;
          if (gunBuild === 1) { line(x, 0, x, y, false); ring(x, V.bloom); }
          else { line(FIELD_W, y, 0, y); line(0, clampY(y - V.double), FIELD_W, clampY(y - V.double)); }
          raiseBarrier(run, P.mend, P.max);
          return;
        case 'cosmo':
          if (gunBuild === 1) { for (const d of [-P.flank, P.flank]) ring(clampX(x + d), V.orbit); return; }
          if (gunBuild === 2) { line(x, TUNING.baseLine, x, 0); ring(x, P.nova); return; }
          break;
      }
    }
    switch (set) {
      case 'rook':
        for (const dx of finish ? [-P.flank, P.flank] : [0]) {
          const at = Math.max(0, Math.min(FIELD_W, x + dx));
          line(at, 0, at, y, false);
          ring(at, P.shell);
        }
        break;
      case 'juno': {
        const sx = finish ? FIELD_W : 0, sy = Math.max(TUNING.gun.y, y + 1);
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
          const start = anchor(run);
          for (let j = c.links! - 1; j >= 0; j--) {
            const i = e.id.indexOf(c['link' + j]!, 0);
            if (i < 0 || i >= e.count || e.hp[i]! <= 0) continue;
            line(px, py, e.x[i]!, e.y[i]!, false);
            strike(i);
            px = e.x[i]!; py = e.y[i]!;
          }
          if (!hit.size && start >= 0) {
            line(px, py, e.x[start]!, e.y[start]!, false);
            strike(start);
          }
          break;
        }
        c.links = 0;
        while (next >= 0 && c.links < P.chain) {
          c['link' + c.links++] = e.id[next]!;
          const pods = run.state.config.revision20 && gunBuild === 2;
          const fork = run.state.config.revision20 && gunBuild === 1;
          if (pods) line(c.links % 2 ? 0 : FIELD_W, TUNING.gun.y, e.x[next]!, e.y[next]!, false);
          else line(px, py, e.x[next]!, e.y[next]!, false);
          px = fork ? x : e.x[next]!; py = fork ? y : e.y[next]!;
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
  };
  attack();
  if (!crown) return;
  if (run.state.config.armourAegis === MYTHIC) {
    const hp = run.state.maxHp;
    raiseBarrier(run, Math.round(hp * AEGIS.recharge), Math.round(hp * AEGIS.cap));
  }
  if (run.state.config.revision18) {
    // Give the actual finisher priority, even in a dense wave.
    switch (set) {
      case 'rook':
        for (const side of [-1, 1]) ring(Math.min(FIELD_W, Math.max(0, x + side * V.crown)), P.shell);
        break;
      case 'juno': line(0, 0, x, y); line(FIELD_W, 0, x, y); break;
      case 'nix': line(0, y, FIELD_W, y); line(x, 0, x, TUNING.baseLine); break;
      case 'hive':
        for (const side of [-1, 1]) {
          const lane = Math.min(FIELD_W, Math.max(0, x + side * P.flank));
          line(lane, 0, lane, TUNING.baseLine);
        }
        break;
      case 'bram': raiseBarrier(run, P.mend, P.max); break;
      case 'cosmo': drawIn(run, 0, x, y, P.nova, P.pull, statsOf(run, 0)); break;
    }
  }
  ring(x, V.crown, y, true);
  if (run.state.config.revision18 && set === 'isla') {
    for (const i of hit) if (e.hp[i]! > 0) freeze(run, 0, i, P.freeze);
  }
}
