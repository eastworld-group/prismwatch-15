import { Q } from '../../data/quirks';
import type { SimEvent } from '../../contracts';
import { TUNING, WEAPONS } from '../../data';
import type { Flight } from './blade';
import type { Battle } from '../core/battle';
import type { LiveMarvel } from './legends';
import type { Rack } from './swarm';
import { weaponStats } from '../build';

// Pool sources are unsigned. Weapon slots occupy the low half, wall guns the high half.
export const WALL = 0x8000;

export type Hit = { -readonly [K in keyof Extract<SimEvent, { kind: 'hit' }>]: Extract<SimEvent, { kind: 'hit' }>[K] };
export type Stats = ReturnType<typeof weaponStats>;

export function statsOf(run: Battle, slot: number, rank?: number) {
  const w = run.state.weapons[slot]!;
  return weaponStats(run.build, w.weapon, rank ?? w.rank);
}

export function createCombat(quirks = false) {
  const n = TUNING.maxEnemies, m = TUNING.maxProjectiles;
  const burns = {
    slamAt: new Uint32Array(n), startY: new Float64Array(n), rise: new Float64Array(n), gather: new Float64Array(n),
    burningId: new Uint32Array(n), burnUntil: new Uint32Array(n), burnSource: new Uint16Array(n),
    burnDps: new Float64Array(n), thawSource: new Uint16Array(n),
  };
  const lives = new Uint16Array(m);
  const patches = { rank: new Uint8Array(m), yellow: new Uint8Array(m) };
  return {
    burns, lives, patches,
    marks: { rayId: new Uint32Array(n), rays: new Uint8Array(n), ember: new Uint32Array(n) },
    beforeY: new Float64Array(n),
    // Pool columns are already hashed with their entities. Only these timers and counters remain.
    progress: {
      lines: quirks ? { next: 0, first: 0, at: new Uint32Array(Q.lines), x: new Float64Array(Q.lines), y: new Float64Array(Q.lines), hit: new Float64Array(Q.lines) } : undefined,
      // Removing other entities can move both the blade and its victims to new slots.
      blades: {} as Record<number, Flight>,
      tracking: { hand: null as { x: number; y: number } | null, target: 0, speed: 1, aligned: false },
      counters: new Uint32Array(WEAPONS.length), beamWait: new Float64Array(WEAPONS.length),
      /** What each beam last heated up. */
      heated: new Uint32Array(WEAPONS.length),
      rackTicks: [] as number[], valveTicks: [] as number[], counterReady: [] as number[], hotUntil: 0,
      weldedWave: 0, saves: [] as number[], drones: [] as number[], wave: 0, opening: false, salvos: [] as number[], temporaryHp: 0,
      /** Family attack timers and worn gear counters, deadlines and targets. */
      clocks: {} as Record<string, number>,
      /** Machines whose first hit is over. Only kept while Ambush needs it. */
      struck: new Set<number>(),
      /** What kills have given back to the Power Shot since it last fired. */
      refunded: 0,
      /** What still waits in the launcher of each weapon. */
      racks: [] as Rack[],
      /** What Legendary powers have put on the field, and the machines that a black hole has dropped at the top once. */
      marvels: [] as LiveMarvel[], vanished: new Set<number>(),
      /** Machines that one of them held still in the last tick. */
      stopped: [] as number[],
      /** Damage saved up for the next bouncing shot of each weapon. */
      carom: [] as { saved: number; at: number }[],
    },
    /** What `worth` came to this tick. */
    worth: { tick: -1, value: 0 },
    /** This tick's hit events by enemy and colour. A crowd in a blast reports one number each, not hundreds. */
    hits: { tick: -1, seen: new Map<number, Hit>() },
    /** True while flames or a beam do their damage, which comes in many small bites. */
    steady: false,
    /** Damage on its way to each machine, counted once a tick. */
    reserve: { tick: -1, by: new Map<number, number>() }, taken: new Uint8Array(n),
    // Scratch arrays are reused for every shot.
    chained: new Uint8Array(n), line: new Uint16Array(n), entry: new Float64Array(n), victims: new Uint16Array(n),
  };
}

export function isBoss(run: Battle, i: number) {
  return run.state.boss?.id === run.state.enemies.id[i];
}

export function alight(run: Battle, i: number) {
  const b = run.combat.burns;
  return b.burningId[i] === run.state.enemies.id[i] && b.burnUntil[i]! > run.state.tick;
}
