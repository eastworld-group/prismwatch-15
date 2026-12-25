import { appetite, blastSize, widerKills } from './quirks';
import { FIELD_W, GROUND_KINDS, TICKS_PER_SECOND, type Colour, type FusionColour } from '../../contracts';
import { Q } from '../../data/quirks';
import { COMBAT } from '../../data';
import type { Battle } from '../core/battle';
import { gripOn, tooHeavy } from '../foes/fall';
import { splash, strength } from './damage';
import { jump } from './fusions';
import { ricochet } from './ricochet';
import { launch } from './launch';
import { vanish } from './legends';
import { isBoss, statsOf, type Stats } from './state';
import { BEAM_PERIOD, chill } from './statuses';
import { definitions, radiusOf, seekers, target } from './targeting';

const fire = GROUND_KINDS.indexOf('fire'), mine = GROUND_KINDS.indexOf('mine'), pull = GROUND_KINDS.indexOf('pull');

function patch(run: Battle, source: number, kind: number, x: number, y: number, radius: number,
  amount: number, ticks: number, rank: number, yellow = false) {
  const { fires: f, combat: { patches } } = run;
  if (f.count === f.capacity) {
    const last = f.count - 1;
    const total = kind === fire ? amount * ticks / TICKS_PER_SECOND : amount;
    f.dps[last]! += f.kind[last] === fire ? total * TICKS_PER_SECOND / f.remaining[last]! : total;
    return;
  }
  const i = f.count++;
  f.kind[i] = kind;
  f.x[i] = x;
  f.y[i] = y;
  f.radius[i] = radius;
  f.source[i] = source;
  f.dps[i] = amount;
  f.remaining[i] = ticks;
  f.nextHit[i] = run.state.tick + (kind === mine ? ticks : 0);
  patches.rank[i] = rank;
  patches.yellow[i] = Number(yellow);
}

export function ignite(run: Battle, source: number, x: number, y: number, radius: number, dps: number, ticks: number) {
  patch(run, source, fire, x, y, radius, dps, ticks, run.state.weapons[source]!.rank);
}

/** A second blast on the same spot, a little later. */
export function plant(run: Battle, source: number, x: number, y: number, radius: number, amount: number, ticks: number) {
  patch(run, source, mine, x, y, radius, amount, ticks, run.state.weapons[source]!.rank);
}

export function gravity(run: Battle, source: number, x: number, y: number, amount: number, rank: number) {
  const stats = statsOf(run, source, rank);
  patch(run, source, pull, x, y, stats.splash! * run.build.stats['splash-radius'], amount, COMBAT.gravity.ticks, rank);
}

function suspend(run: Battle, x: number, y: number, radius: number, pullDistance: number) {
  const { grid, state: { enemies: e, tick }, combat: { burns: b } } = run;
  const { ticks, rest, height, gather } = COMBAT.gravity;
  const hook = run.build.hooks.get('undertow');
  const reach = pullDistance * gather + (hook ? hook.params.pull! * hook.copies : 0);
  const count = grid.circle(x, y, radius);
  for (let j = 0; j < count; j++) {
    const i = grid.matches[j]!;
    if (isBoss(run, i) || tooHeavy(run, i) || !gripOn(run, i)) continue;
    if (b.slamAt[i] && tick < b.slamAt[i]! + rest) continue;
    const edge = radiusOf(e, i);
    const centre = Math.max(edge, Math.min(FIELD_W - edge, x));
    b.slamAt[i] = tick + ticks - 1;
    b.startY[i] = e.y[i]!;
    b.rise[i] = Math.min(height * gripOn(run, i), Math.max(0, e.y[i]! - edge));
    b.gather[i] = e.x[i]! + Math.max(-reach, Math.min(reach, centre - e.x[i]!));
  }
}

export function drawIn(run: Battle, source: number, x: number, y: number, radius: number, distance: number, stats: Stats) {
  const { grid, state: { enemies: e } } = run;
  const count = grid.circle(x, y, radius);
  let moved = false;
  for (let j = 0; j < count; j++) {
    const i = grid.matches[j]!;
    chill(run, source, i, stats);
    if (!distance || isBoss(run, i)) continue;
    const dx = x - e.x[i]!, dy = y - e.y[i]!;
    const share = Math.min(1, distance / Math.max(1, Math.sqrt(dx * dx + dy * dy)));
    e.x[i]! += dx * share;
    // Drawn up is held back, and machines get used to that as they do to cold.
    const lift = dy < 0 ? -dy * share * gripOn(run, i) : 0;
    // A player pull can gather sideways or lift. Repeated blasts near the
    // wall used to drag a whole pack into the city on the very same tick.
    if (dy < 0) e.y[i]! -= lift;
    else if (!run.state.config.revision21) e.y[i]! += dy * share;
    e.held[i]! += lift;
    moved = true;
  }
  if (moved) grid.rebuild();
}

// Only original explosions enter here. Echoes, fire and mines use plain splash.
export function blast(run: Battle, source: number, x: number, y: number, radius: number, amount: number,
  colour: Colour | FusionColour, exclude = -1, echo = 0, plain = false) {
  const payback = !plain && run.combat.progress.clocks.wideLeft;
  const wide = plain ? radius : blastSize(run, x, y, radius, exclude), from = run.deaths.count;
  splash(run, source, x, y, wide, amount, colour, exclude, false, plain, radius, payback ? wide / Q.double : wide);
  if (wide > radius) widerKills(run, from, x, y, radius);
  // What follows is a weapon's work again and gets its strength later.
  if (plain) amount /= strength(run, source);
  const { hooks } = run.build;
  const arc = hooks.get('conductive');
  if (arc) jump(run, source, x, y, exclude, amount * arc.params.share!, arc.params.targets! * arc.copies, COMBAT.jumpRange, colour);
  const crater = hooks.get('deep-crater');
  if (crater) echo += crater.params.share! * crater.copies;
  if (echo) patch(run, source, mine, x, y, radius, amount * echo, COMBAT.echoTicks, run.state.weapons[source]!.rank, colour === 'yellow');
}

export function aftermath(run: Battle, source: number, x: number, y: number, enemy: number, amount: number,
  stats: Stats, radius = (stats.splash ?? 0) * run.build.stats['splash-radius'], gravitational = false) {
  const w = run.state.weapons[source]!;
  const colour = definitions.get(w.weapon)!.colour;
  const hook = run.build.hooks.get('undertow');
  const distance = (stats.pull ?? 0) + (hook ? hook.params.pull! * hook.copies : 0);
  if (gravitational) {
    if (stats.slow || stats.freezeEvery) {
      const count = run.grid.circle(x, y, radius);
      for (let j = 0; j < count; j++) chill(run, source, run.grid.matches[j]!, stats, true);
    }
    ricochet(run, source, -1, x, y, amount);
  } else if (distance || (radius && (stats.slow || stats.freezeEvery))) {
    drawIn(run, source, x, y, radius || COMBAT.pullRadius, distance, stats);
  }
  if (radius) {
    blast(run, source, x, y, radius, amount, colour, enemy, stats.echo);
    if (stats.burnDps && !stats.dps) ignite(run, source, x, y, radius,
      stats.burnDps, stats.burnTicks ?? COMBAT.burnTicks);
  }
  if (enemy < 0 && stats.jumps) jump(run, source, x, y, enemy, amount * (stats.jumpShare ?? COMBAT.jumpShare),
    stats.jumps, stats.jumpRange ?? COMBAT.jumpRange, colour, stats);
  if (stats.mines) {
    for (let j = 0; j < stats.mines; j++) patch(run, source, mine, x, y, radius || COMBAT.mineRadius,
      stats.mineDamage ?? amount, COMBAT.mineTicks * (j + 1), w.rank);
  }
  if (stats.minis) {
    const next = target(run, seekers);
    if (next >= 0) for (let j = 0; j < stats.minis; j++) {
      launch(run, source, 'mini-missile', next, stats.miniDamage ?? amount, w.rank, x, y, true);
    }
  }
}

export function burn(run: Battle) {
  const { fires: f, combat: { patches }, state: { tick } } = run;
  for (let i = f.count - 1; i >= 0; i--) {
    const source = f.source[i]!, x = f.x[i]!, y = f.y[i]!, radius = f.radius[i]!, amount = f.dps[i]!;
    const colour = definitions.get(run.state.weapons[source]!.weapon)!.colour;
    if (f.kind[i] === fire) {
      if (tick >= f.nextHit[i]!) {
        const duration = Math.min(BEAM_PERIOD, f.remaining[i]!);
        run.combat.steady = true;
        splash(run, source, x, y, radius, amount * duration / TICKS_PER_SECOND, colour, -1, true);
        run.combat.steady = false;
        f.nextHit[i]! += duration;
      }
    } else if (f.kind[i] === pull) {
      const stats = statsOf(run, source, patches.rank[i]!);
      if (f.remaining[i] === COMBAT.gravity.ticks) suspend(run, x, y, radius, stats.pull!);
      if (f.remaining[i] === 1) {
        // Restore only the height this field took, before checking the blast rim.
        const { enemies: e } = run.state, b = run.combat.burns;
        for (let k = 0; k < e.count; k++) {
          if (b.slamAt[k] !== tick || !b.rise[k]) continue;
          e.y[k] = Math.min(b.startY[k]!, e.y[k]! + b.rise[k]!);
          b.rise[k] = 0;
        }
        run.grid.rebuild();
        run.removeFire(i);
        aftermath(run, source, x, y, -1, appetite(run, x, y, radius, amount), stats, radius, true);
        vanish(run, x, y, radius);
        continue;
      }
    } else if (f.kind[i] === mine) {
      f.remaining[i] = Math.max(0, f.nextHit[i]! - tick);
      if (f.remaining[i]) continue;
      splash(run, source, x, y, radius, amount, patches.yellow[i] ? 'yellow' : colour);
      run.removeFire(i);
      continue;
    }
    if (!--f.remaining[i]!) run.removeFire(i);
  }
}
