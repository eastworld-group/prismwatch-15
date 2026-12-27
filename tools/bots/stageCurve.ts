// How hard is every stage for a player who picks one of the offered builds and follows it, at ×4 with auto aim?
//   npx tsx tools/bots/stageCurve.ts careers saves.json 1-8          (complete campaigns: the save on the first visit to each stage)
//   npx tsx tools/bots/stageCurve.ts curve saves.json 1-50 [repeats] (one line of JSON for each battle, then the win rate of each stage)
// Each call uses one core. Split the players or the stages to run several side by side.
import { readFileSync, writeFileSync } from 'node:fs';
import { FAMILY_IDS, type CardId, type Save, type SimEvent, type StageId } from '../../src/contracts';
import { CARDS } from '../../src/data';
import { runConfig } from '../../src/meta';
import { createSim } from '../../src/sim';
import { Rng } from '../../src/sim/rng';
import { career } from './career';
import { sensible } from './policy';

interface Visit { player: number; stage: number; save: Save }
const [, , mode, file, range = '1-8', repeats = '2'] = process.argv, [from, to = from] = range.split('-').map(Number) as [number, number?];
const family = new Map(CARDS.map(c => [c.id, c.family]));

function battle({ player, stage, save }: Visit, again: number) {
  const seed = player * 99 + stage + again * 10_000, rng = new Rng(seed), events: SimEvent[] = [];
  const sim = createSim(runConfig(save, { stage: stage as StageId, seed, endless: false })), s = sim.state;
  let seq = 0, build = '';
  sim.send({ tick: 0, seq: seq++, kind: 'speed', speed: 4 });
  sim.send({ tick: 0, seq: seq++, kind: 'auto-aim', enabled: true });
  function choose(offers: readonly CardId[], planner: boolean): CardId {
    if (planner) {
      const plans = offers.filter(id => FAMILY_IDS.some(f => id === `plan-${f}`));
      if (!plans.length) return offers[0]!;
      const card = plans[rng.int(plans.length)]!;
      build = card.slice('plan-'.length);
      return card;
    }
    const mine = offers.filter(id => build && family.get(id) === build);
    return sensible(s, mine.length ? mine : offers);
  }
  for (let i = 0; i < 60_000; i++) {
    const result = sim.result();
    if (result) return { player, stage, build, won: result.won, waves: result.wavesCleared, kills: result.kills };
    if (s.draft) sim.send({ tick: s.tick, seq: seq++, kind: 'pick', card: choose(s.draft.offers, s.draft.visitor === 'planner') });
    sim.step();
    sim.drainEvents(events);
    events.length = 0;
  }
  throw Error(`Stage ${stage}, player ${player}: no end`);
}

if (!file || (mode !== 'careers' && mode !== 'curve')) throw Error('See the top of this file');
if (mode === 'careers') {
  const visits: Visit[] = [];
  for (let player = from; player <= to!; player++) {
    let last = 0;
    const { runs, wins, final } = career(createSim, player, 400, 'lazy', 4, undefined, undefined, (save, stage) => { if (stage > last) { visits.push({ player, stage, save }); last = stage; } });
    // As stage 51: what he owns after the campaign, for Ascension and Endless.
    if (final) visits.push({ player, stage: 51, save: final });
    let streak = 0, worst = 0, at = 0;
    for (const run of runs) { streak = run.won ? 0 : streak + 1; if (streak > worst) { worst = streak; at = run.stage; } }
    console.log(`Player ${player}: ${runs.length} runs for ${Object.keys(wins).length} stages, longest losing streak ${worst} on stage ${at}`);
  }
  writeFileSync(file, JSON.stringify(visits));
} else {
  const rate = new Map<number, number[]>();
  for (const visit of (JSON.parse(readFileSync(file, 'utf8')) as Visit[]).filter(v => v.stage >= from && v.stage <= to!)) for (let again = 0; again < Number(repeats); again++) {
    const out = battle(visit, again);
    console.log(JSON.stringify(out));
    rate.set(out.stage, [...rate.get(out.stage) ?? [], Number(out.won)]);
  }
  for (const [stage, won] of [...rate].sort((a, b) => a[0] - b[0])) console.log(`Stage ${stage}: ${Math.round(100 * won.reduce((a, b) => a + b, 0) / won.length)}% of ${won.length}`);
}
