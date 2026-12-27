import { heldWaves } from '../../data/tour';
import type { CreateSim } from '../../contracts';
import type { Draft } from '../run';
import { createBattle, type Battle } from './battle';
import { hash } from './hash';
import { send, step } from './step';

export function createSimWith(draft: Draft, slugs?: Battle['slugs']): CreateSim {
  return config => {
    const run = createBattle(config, draft);
    run.slugs = slugs;
    if (config.start) draft.begin(run, config.start);
    const { state, events } = run;
    return {
      state,
      send(command) { send(run, command); },
      step() { step(run); },
      drainEvents(into) {
        for (let i = 0; i < events.length; i++) into.push(events[i]!);
        events.length = 0;
      },
      hash() { return hash(run); },
      get blocked() { return run.blocked; },
      result(cashOut = false) {
        const finished = state.phase === 'won' || state.phase === 'lost';
        const collect = !finished && cashOut && state.config.endless && heldWaves(state) > 0;
        if (!finished && !collect) return null;
        const won = state.phase === 'won', at = state.boss ? state.enemies.id.indexOf(state.boss.id) : -1;
        return {
          ...(collect && { cashedOut: true, cashOutWave: state.wave }),
          won, wavesCleared: collect ? heldWaves(state) : won ? state.wave : state.wave - 1,
          ticks: state.tick, level: state.level, kills: state.kills, hp: state.hp, maxHp: state.maxHp, hurtBy: { ...run.hurtBy }, bombs: { ...run.bombs }, perfects: run.perfects, powerDamage: run.powerDamage,
          config: state.config, fusions: [...state.fusions], cards: [...state.cards], ...(state.steps && { steps: { ...state.steps } }),
          coins: state.coins, elites: run.elites, bosses: [...run.bosses], blocked: run.blocked,
          bossLeft: state.config.endless || !run.metBoss ? null : won || at < 0 ? 0 : Math.max(0, state.enemies.hp[at]! / state.enemies.maxHp[at]!), damageByWeapon: { ...run.damage },
          damageByTurret: { ...run.turretDamage },
        };
      },
    };
  };
}
