import { bossFocus } from '../../src/data/bosses';
import { TICKS_PER_SECOND } from '../../src/contracts';
import type { CardId, CommandBody, CreateSim, RunConfig, RunResult, SimEvent, SimState, Speed } from '../../src/contracts';
import { Rng } from '../../src/sim/rng';
import { aim, sensible } from './policy';

/** All of them let the robot fight. `lazy` only picks cards, with a plan. `random` only picks cards, any of them. `human` picks with a plan and also turns the gun twice a second, up to 3 degrees off. */
export type Bot = 'human' | 'lazy' | 'random';

function checkState(s: Readonly<SimState>) {
  const { enemies: e, projectiles: p, aim: a } = s;
  let sum = s.tick + s.hp + s.maxHp + s.light + s.level + s.coins + a.x + a.y + (s.skill?.cooldown ?? 0);
  for (let i = 0; i < e.count; i++) sum += e.x[i]! + e.y[i]! + e.hp[i]! + e.vx[i]! + e.shield[i]!;
  for (let i = 0; i < p.count; i++) sum += p.x[i]! + p.y[i]! + p.vx[i]! + p.vy[i]! + p.damage[i]!;
  if (!Number.isFinite(sum)) throw Error(`non-finite state at tick ${s.tick}`);
}

export interface Trace { offered: CardId[]; taken: CardId[]; seconds: number }

export function simulate(createSim: CreateSim, bot: Bot, config: RunConfig, speed: Speed = 1, trace?: Trace): RunResult {
  const sim = createSim(config), rng = new Rng(~config.seed), events: SimEvent[] = [];
  const s = sim.state, limit = config.endless ? 400_000 : 60_000;
  // In quarters of a real 60 Hz frame, so a boss warning can slow to x1 mid-reaction.
  let seq = 0, elapsed = 0, nextLook = 0;
  let pending: { at: number; turn?: CommandBody } | undefined;
  sim.send({ tick: 0, seq: seq++, kind: 'speed', speed });
  sim.send({ tick: 0, seq: seq++, kind: 'auto-aim', enabled: true });
  for (let steps = 0; steps < limit; steps++) {
    const result = sim.result();
    if (result) {
      if (trace) trace.seconds = elapsed / (4 * TICKS_PER_SECOND);
      return result;
    }
    const { tick } = s;
    if (s.draft) {
      const { offers } = s.draft;
      const card = bot === 'random' ? offers[rng.int(offers.length)]! : sensible(s, offers);
      trace?.offered.push(...offers);
      trace?.taken.push(card);
      sim.send({ tick, seq: seq++, kind: 'pick', card });
    }
    else {
      if (tick % 60 === 0) checkState(s);
      if (bot === 'human') {
        if (elapsed >= nextLook) {
          pending = { at: elapsed + 12 * 4, turn: aim(s, rng, 0.055) };
          nextLook += 30 * 4;
        }
        if (pending && elapsed >= pending.at) {
          if (pending.turn) sim.send({ tick, seq: seq++, ...pending.turn });
          pending = undefined;
        }
      }
      elapsed += bossFocus(s) ? 4 : 4 / speed;
    }
    sim.step();
    events.length = 0;
    sim.drainEvents(events);
  }
  throw Error(`seed ${config.seed}, stage ${config.stage}: no end after ${limit} steps`);
}
