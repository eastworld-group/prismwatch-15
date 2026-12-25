import { FIELD_W } from '../../contracts';
import { ECONOMY, ENEMIES, FOES } from '../../data';
import type { Battle } from '../core/battle';
import { kinds, spawnEnemy } from '../core/spawning';
import { dropBoost, frozenBirth } from '../combat/boosts';
import { radiusOf } from '../combat/targeting';
import { shootBolt } from './bolts';
import { blink, crack, hatch, lather, rise, shed, skip, spring, shatter, throwDarts, unload, unplug, wire } from './tricks';

export function triangle(t: number, period: number) {
  return 1 - 4 * Math.abs(((t / period + 0.25) % 1) - 0.5);
}

// Called by the pool removal boundary after all secondary deaths have resolved.
// A contact also removes its slot, but never counts as a kill.
export function removeFoe(run: Battle, i: number, drop: (i: number) => void) {
  const { state: s } = run;
  const e = s.enemies;
  run.combat.progress.struck.delete(e.id[i]!);
  run.combat.progress.vanished.delete(e.id[i]!);
  unplug(run, i);
  if (e.hp[i]! > 0) return drop(i);
  const x = e.x[i]!, y = e.y[i]!, tick = s.tick;
  if (e.elite[i]) {
    s.coins += ECONOMY.perElite;
    s.cores++;
    s.picksOwed++;
    run.emit({ tick, kind: 'core', x, y });
  }
  if (s.boss && s.boss.id === e.id[i]) {
    if (!s.boss.mini) {
      const boss = s.boss.boss;
      s.coins += ECONOMY.perBoss;
      run.bosses.push(boss);
      run.emit({ tick, kind: 'boss-death', boss, x, y });
    } else {
      if (s.market === 'watching') s.market = 'earned';
      dropBoost(run, x, y);
    }
    s.boss = null;
    run.bossClock.jamSlot = -1;
  }
  const { id } = ENEMIES[e.kind[i]!]!, split = id === 'splitter', shadow = id === 'echo' && !e.timer[i], life = e.maxHp[i]!, shells = e.timer[i]!;
  const hp = e.maxHp[i]! * FOES.childShare * run.rules.childHp;
  drop(i);
  if (shadow) rise(run, x, y, life);
  if (id === 'nest-egg') crack(run, x, y, life, shells + 1);
  if (id === 'pinwheel') throwDarts(run, x, y, life);
  if (id === 'meteor' && y < FOES.meteor.clear) shatter(run, x, y, life);
  if (!split) return;
  const kind = kinds.get('swarmer')!;
  const radius = ENEMIES[kind]!.radius;
  for (let sign = -1; sign <= 1; sign += 2) {
    const childX = Math.max(radius, Math.min(FIELD_W - radius, x + sign * FOES.childOffset));
    const child = spawnEnemy(run, kind, hp, childX, 0, false, y);
    if (child >= 0) frozenBirth(run, child);
    else {
      run.plan.splice(run.cursor, 0, { tick, kind, hp, x: childX, y, points: 0, elite: false });
    }
  }
}

function mend(run: Battle, i: number) {
  const { grid, state: { enemies: e } } = run;
  const count = grid.circle(e.x[i]!, e.y[i]!, FOES.healRadius);
  let best = -1;
  for (let j = 0; j < count; j++) {
    const k = grid.matches[j]!;
    // Never a boss: six percent of its health a second would undo the whole fight.
    if (k === i || e.hp[k]! >= e.maxHp[k]! || run.state.boss?.id === e.id[k]) continue;
    const missing = e.maxHp[k]! - e.hp[k]!;
    const most = best < 0 ? 0 : e.maxHp[best]! - e.hp[best]!;
    if (missing > most || (missing === most && e.id[k]! < e.id[best]!)) best = k;
  }
  if (best >= 0) e.hp[best] = Math.min(e.maxHp[best]!, e.hp[best]! + FOES.healShare * e.maxHp[best]!);
}

const mender = ENEMIES.findIndex(def => def.id === 'mender');
export function support(run: Battle) {
  const e = run.state.enemies;
  for (let i = 0; i < e.count; i++) {
    if (e.kind[i] !== mender || e.y[i]! < 0 || e.hp[i]! <= 0 || !e.slow[i]) continue;
    if (++e.timer[i]! >= run.rules.healTicks) {
      e.timer[i] = 0;
      mend(run, i);
    }
  }
}

export function moveFoes(run: Battle) {
  const defs = ENEMIES;
  const { rules, state: { enemies: e } } = run;
  for (let i = 0; i < e.count; i++) {
    const def = defs[e.kind[i]!]!;
    if (run.combat.burns.slamAt[i]! > run.state.tick) continue;
    switch (def.id) {
      case 'warden': {
        // Every hit starts it over, see `damage`.
        if (++e.timer[i]! >= rules.shieldTicks) e.shield[i] = Math.max(e.shield[i]!, e.maxHp[i]! * def.shieldShare / (1 - def.shieldShare));
        break;
      }
      case 'weaver': {
        const before = triangle(e.timer[i]!, FOES.weaveTicks);
        e.timer[i]! += e.slow[i]! * rules.weaveSpeed;
        const dx = (triangle(e.timer[i]!, FOES.weaveTicks) - before) * FOES.weaveWidth;
        const radius = radiusOf(e, i);
        e.x[i] = Math.max(radius, Math.min(FIELD_W - radius, e.x[i]! + dx));
        break;
      }
      case 'skipper': skip(run, i); break;
      case 'blinker': blink(run, i); break;
      case 'carrier': unload(run, i); break;
      case 'sandbag': shed(run, i); break;
      case 'jumper-plug': wire(run, i); break;
      case 'spring-box': spring(run, i); break;
      case 'soap-blower': lather(run, i); break;
      // Their beat goes on, cold or not. A Shutter that froze shut would stay shut.
      case 'drummer': case 'shutter': e.timer[i]!++; break;
      case 'bomber': {
        const line = run.state.boss ? FOES.bomberYUnderBoss : FOES.bomberY;
        if (e.y[i]! >= line) {
          // One that already hangs lower stays there when the boss falls.
          e.y[i] = Math.max(line, e.prevY[i]!);
          if (e.slow[i] && ++e.timer[i]! >= rules.boltTicks && shootBolt(run, e.x[i]!, e.y[i]!)) e.timer[i] = 0;
        }
        break;
      }
    }
  }
  hatch(run);
}
