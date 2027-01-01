import { hullHit } from '../foes/duel';
import { Q } from '../../data/quirks';
import type { Colour, FusionColour } from '../../contracts';
import { ELITE, ENEMIES, FOES, THREATS, TUNING } from '../../data';
import type { Battle } from '../core/battle';
import { airborne, hitScale } from '../foes/boss';
import { recordBossHit } from '../foes/bossTraits';
import { flinch, pop } from '../foes/tricks';
import { definitions, shut } from './targeting';
import { alight, isBoss, statsOf, type Hit } from './state';

const colourStat = { red: 'damage-red', green: 'damage-green', blue: 'damage-blue' } as const;

const colours: readonly (Colour | FusionColour)[] = ['red', 'green', 'blue', 'yellow', 'cyan', 'magenta'];
function report(run: Battle, i: number, amount: number, colour: Colour | FusionColour, focused: boolean, armoured: boolean) {
  const { enemies: e, tick } = run.state, { hits } = run.combat;
  if (hits.tick !== tick) { hits.tick = tick; hits.seen.clear(); }
  const key = (e.id[i]! * 2 + Number(focused)) * colours.length + colours.indexOf(colour), old = hits.seen.get(key);
  if (old) { old.amount += amount; old.armoured &&= armoured; return; }
  const event: Hit = { tick, kind: 'hit', target: e.id[i]!, x: e.x[i]!, y: e.y[i]!, amount, colour, focused, armoured };
  hits.seen.set(key, event);
  run.emit(event);
}

/** Everything that makes this weapon stronger, whatever it hits. */
export function strength(run: Battle, source: number): number {
  const { stats } = run.build;
  return stats.damage * stats[colourStat[definitions.get(run.state.weapons[source]!.weapon)!.colour]] * (statsOf(run, source).power ?? 1);
}

// `shared` damage came over the wire of Triplets and goes no further.
// `plain` damage is a share of a machine's own health: nothing that strengthens Rusty changes it.
// Secondary damage still gets the originating weapon's stats and attribution, but cannot seed another chain.
export function damage(run: Battle, source: number, i: number, base: number, secondary: boolean, colour?: FusionColour, plain = false, shared = false) {
  const { state, build, deaths } = run;
  const e = state.enemies;
  if (e.hp[i]! <= 0 || (e.wrap[i] && pop(run, i))) return;
  const weapon = state.weapons[source]!.weapon;
  const primary = definitions.get(weapon)!.colour;
  const { stats, hooks } = build;
  const local = statsOf(run, source);
  const boss = isBoss(run, i);
  // Shared and splash hits already have both lookups used by strength().
  let raw = plain ? base : base * (stats.damage * stats[colourStat[primary]] * (local.power ?? 1));
  raw *= hitScale(run, i, run.piercing ? undefined : weapon);
  if (!plain && state.skill?.active && run.skill) {
    const { id } = state.skill;
    if (id === 'overdrive' || id === 'eclipse') raw *= run.skill.params.damage!;
    if (id === 'deep-freeze' && e.frozenUntil[i]! > state.tick) raw *= 1 + run.skill.params.bonus!;
  }
  const focused = !!e.lit[i];
  if (focused && !plain) {
    let bonus = TUNING.lock.bonus * stats['lock-bonus'];
    if (state.config.revision25) bonus += TUNING.lock.wideBonus * (stats['lock-width'] - 1) + TUNING.lock.echoBonus * (hooks.get('lock-echo')?.copies ?? 0);
    raw *= 1 + bonus;
  }
  if (!run.piercing && !boss && state.threats.some(t => t.kind === 'beacon')) raw *= THREATS.beaconShield;
  const closed = shut(e, i), shelter = (e.sheltered[i] ? FOES.parasol.share : 1) * (closed ? FOES.shutter.share : 1);
  raw *= shelter;
  const kindling = hooks.get('kindling');
  if (!plain && kindling && alight(run, i)) raw *= 1 + kindling.params.bonus!;
  const shatter = hooks.get('shatter');
  if (!plain && shatter && e.slow[i]! < 1) raw *= 1 + shatter.params.bonus! * shatter.copies;
  const stand = hooks.get('last-stand')?.params;
  if (!plain && stand && state.hp < state.maxHp * stand.below!) raw *= stand.multiplier!;

  const armour = focused && hooks.has('armour-break') ? 0
    : ENEMIES[e.kind[i]!]!.armour * (e.elite[i] ? ELITE.armour : 1) * (1 - e.shaken[i]!);
  const hit = Math.max(raw - armour, TUNING.minHitShare * raw);
  const absorbed = Math.min(e.shield[i]!, hit);
  e.shield[i]! -= absorbed;
  if (ENEMIES[e.kind[i]!]!.shieldShare) e.timer[i] = 0;
  const before = e.hp[i]!;
  // The first hit takes a share of the machine, whatever fired it.
  const ambush = hooks.get('ambush'), { struck } = run.combat.progress;
  const bite = ambush && !boss && !shared && !struck.has(e.id[i]!) ? ambush.params.share! * e.maxHp[i]! * shelter : 0;
  if (bite) struck.add(e.id[i]!);
  const loss = boss && state.boss?.duel && !plain ? hullHit(state.boss, hit - absorbed, e.maxHp[i]!) : hit - absorbed;
  const after = before - loss - bite;
  const execute = Math.max(hooks.get('execute')?.params.share ?? 0, local.execute ?? 0);
  // A boss up in the air comes down before he breaks, so everybody sees it.
  e.hp[i] = !boss && after < execute * e.maxHp[i]! ? 0 : Math.max(boss && airborne(run) ? Math.min(before, 1) : 0, after);
  const amount = before - e.hp[i]! + absorbed;
  if (boss && run.bossClock.traits) recordBossHit(run, weapon, amount, absorbed);
  if (run.piercing) run.powerDamage += amount;
  else run.damage[weapon] = (run.damage[weapon] ?? 0) + amount;
  report(run, i, amount, colour ?? primary, focused, closed || hit < raw * 0.5);
  if (!e.hp[i]) {
    const j = deaths.count++;
    deaths.enemy[j] = i;
    deaths.source[j] = source;
    deaths.secondary[j] = Number(secondary);
  }
  flinch(run, i, source, amount, shared);
}

export function splash(run: Battle, source: number, x: number, y: number, radius: number,
  base: number, colour: Colour | FusionColour, exclude = -1, ground = false, plain = false, original = radius, full = radius) {
  const { grid, state } = run;
  if (!ground) run.emit({ tick: state.tick, kind: 'splash', x, y, radius: Math.min(radius, Math.max(original, Q.maxFlash)), colour });
  const count = grid.circle(x, y, radius);
  for (let j = 0; j < count; j++) {
    const i = grid.matches[j]!;
    if (i === exclude) continue;
    let amount = base;
    if (full < radius) {
      const dx = state.enemies.x[i]! - x, dy = state.enemies.y[i]! - y;
      if (dx * dx + dy * dy > full * full) amount *= Q.fringe;
    }
    damage(run, source, i, amount, true, colour === 'yellow' ? colour : undefined, plain);
  }
}
