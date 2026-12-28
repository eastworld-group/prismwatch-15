// Is every weapon, every full set and every build equally good? Each weapon fights with each build on the same stages, in the gear a player had there.
//   npx tsx tools/bots/setsRun.ts saves.json[,more.json] 1/8 [repeats] [guns] [mixed,full]   (part 1 of 8, one line of JSON for each battle)
// The saves come from `stageCurve.ts careers`. `mixed` changes only the weapon, `full` puts on all six pieces of its set. ×4, auto aim.
import { readFileSync } from 'node:fs';
import { FAMILY_IDS, SLOTS, type CardId, type FamilyId, type GunId, type ItemKey, type Save, type SimEvent, type StageId } from '../../src/contracts';
import { CARDS, gunParts } from '../../src/data';
import { runConfig } from '../../src/meta';
import { RACK } from '../../src/meta/guns';
import { createSimWith } from '../../src/sim';
import { draft } from '../../src/sim/draft';
import { score } from './evenMeasure';
import { sensible } from './policy';

interface Visit { player: number; stage: number; save: Save }
const STAGES = [14, 20, 27, 33, 39, 44, 48, 50];
const [, , files, part, repeats = '1', guns = 'all', gear = 'mixed,full'] = process.argv, [mine, parts] = part!.split('/').map(Number) as [number, number];
const visits = files!.split(',').flatMap(f => JSON.parse(readFileSync(f, 'utf8')) as Visit[]), family = new Map(CARDS.map(c => [c.id, c.family]));

/** The same tiers in every place, with another weapon or a whole other set. */
export function dressed(save: Save, gun: GunId, full: boolean): Save {
  const [set] = gunParts(gun), worn = { ...save.worn };
  for (const slot of SLOTS) {
    const now = worn[slot], tier = now ? now.split(':')[1]! : '1';
    if (slot === 'gun') worn[slot] = `${gun}:${tier}` as ItemKey;
    else if (full) worn[slot] = `${set}-${slot}:${tier}` as ItemKey;
  }
  const bag: Record<string, number> = {};
  for (const key of Object.values(worn)) if (key) bag[key] = 1;
  return { ...save, worn, bag };
}

function battle(save: Save, stage: number, plan: FamilyId, seed: number) {
  const events: SimEvent[] = [];
  const sim = createSimWith({ ...draft, open(run, visitor) {
    draft.open(run, visitor);
    if (run.state.draft?.visitor === 'planner') run.state.draft.offers = [`plan-${plan}` as CardId];
  } })(runConfig(save, { stage: stage as StageId, seed, endless: false }));
  const s = sim.state;
  let seq = 0, build: FamilyId | '' = '';
  sim.send({ tick: 0, seq: seq++, kind: 'speed', speed: 4 });
  sim.send({ tick: 0, seq: seq++, kind: 'auto-aim', enabled: true });
  for (let i = 0; i < 60_000; i++) {
    const result = sim.result();
    if (result) return result;
    if (s.draft) {
      const { offers, visitor } = s.draft, own = offers.filter(id => build && family.get(id) === build);
      if (visitor === 'planner') build = plan;
      sim.send({ tick: s.tick, seq: seq++, kind: 'pick', card: visitor === 'planner' ? offers[0]! : sensible(s, own.length ? own : offers) });
    }
    sim.step();
    sim.drainEvents(events);
    events.length = 0;
  }
  throw Error(`Stage ${stage}: no end`);
}

let n = 0;
const rack = guns === 'all' ? RACK : RACK.filter(g => guns.split(',').includes(g));
for (let again = 0; again < Number(repeats); again++) for (const stage of STAGES) for (const plan of FAMILY_IDS) for (const gun of rack) {
  // The same players and luck for every weapon and build, so that nothing else differs.
  const here = visits.filter(v => v.stage === stage), at = STAGES.indexOf(stage) + again * 3, visit = here[at % here.length]!;
  for (const kind of gear.split(',')) {
    if (n++ % parts !== mine - 1) continue;
    const r = battle(dressed(visit.save, gun, kind === 'full'), stage, plan, 500 + at + stage * 100 + again * 10_000);
    console.log(JSON.stringify({ gun, kind, plan, stage, tier: Number(visit.save.worn.gun!.split(':')[1]), won: r.won, score: Math.round(score(r) * 1000) / 1000 }));
  }
}
