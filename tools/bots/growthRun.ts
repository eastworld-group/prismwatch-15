// node --import tsx tools/bots/growthRun.ts
// Add --capture file.json once, then --replay file.json for fast, matched
// economy comparisons. Replay keeps battle outcomes fixed, including losses.
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { ITEM_TIERS, SLOTS, type GunId, type RunResult } from '../../src/contracts';
import { STAGES, TIER_NAMES } from '../../src/data';
import { openTier } from '../../src/meta/awake';
import { heldGun } from '../../src/meta/guns';
import { tierOf } from '../../src/meta/items';
import { createMeta } from '../../src/meta';
import { planOf, spend, type Career, type Run } from './career';
import { playCareers } from './pool';

const bands = [1, 11, 21, 31, 41];
type History = Pick<Career, 'player' | 'error' | 'wins'> & { runs: Pick<Run, 'stage' | 'worn' | 'left'>[] };
function replay(results: RunResult[], i: number): History {
  const player = i + 1, plan = planOf(player);
  const meta = createMeta({ getItem: () => null, setItem() {} }), wins: Career['wins'] = {};
  const runs = results.map((result, j) => {
    const { stage, seed } = result.config;
    if (seed !== player * 1000 + j + 1 || stage !== meta.save.stagesWon.length + 1) throw Error('Unexpected run order');
    meta.finish(result);
    spend(meta, plan);
    if (result.won) wins[stage] = j + 1;
    return { stage, worn: meta.save.worn, left: meta.save.coins };
  });
  return { player, wins, runs };
}

function growth(c: History) {
  if (c.error || !c.wins[STAGES.length]) throw Error(c.error ?? 'Unfinished career ' + c.player);
  const guns = new Set<GunId>(), first = ITEM_TIERS.map(() => '-');
  const runs = c.runs.map(({ stage, worn }, i) => {
    const before = c.runs[i - 1]?.worn, gun = heldGun({ worn });
    const fresh = gun && !guns.has(gun);
    if (gun) guns.add(gun);
    const tiers = SLOTS.map(slot => tierOf(worn[slot]));
    for (const tier of tiers) if (tier && first[tier - 1] === '-') first[tier - 1] = (i + 1) + '@' + stage;
    const up = SLOTS.some(slot => tierOf(worn[slot]) > (before ? tierOf(before[slot]) : 0));
    const cap = openTier({ stagesWon: STAGES.slice(0, stage - 1).map(s => s.id) });
    const strength = before ? SLOTS.reduce((sum, slot) => sum + Math.min(cap, tierOf(before[slot])), 0) : 0;
    return { stage, strength, dry: !fresh && !up };
  });
  const last = c.runs.at(-1)!;
  const end = ITEM_TIERS.map(tier => SLOTS.filter(slot => tierOf(last.worn[slot]) === tier).length);
  return { player: c.player, runs, first, end, coins: last.left };
}

function stretches(runs: { dry: boolean }[]) {
  const gaps: number[] = [];
  let gap = 0;
  for (const r of runs) {
    if (r.dry) gap++;
    else if (gap) { gaps.push(gap); gap = 0; }
  }
  if (gap) gaps.push(gap);
  return gaps;
}

function stats(values: number[]) {
  const sorted = values.sort((a, b) => a - b), mid = sorted.length / 2;
  const median = sorted.length ? (sorted[Math.floor(mid)]! + sorted[Math.ceil(mid) - 1]!) / 2 : 0;
  return median + '/' + (sorted.at(-1) ?? 0);
}

process.env.BOT_WORKERS = String(Math.min(2, Math.max(1, Number(process.env.BOT_WORKERS) || 2)));
const { values } = parseArgs({ options: { capture: { type: 'string' }, replay: { type: 'string' } } });
if (values.capture && values.replay) throw Error('Choose capture or replay');
async function measure() {
  if (values.replay) {
    console.log('Fixed lazy battle outcomes. Only rewards and shopping are replayed.');
    const results = JSON.parse(readFileSync(values.replay, 'utf8')) as RunResult[][];
    if (results.length !== 8) throw Error('Expected eight careers');
    return results.map(replay).map(growth);
  }
  const careers = await playCareers(8, { length: 500, bot: 'lazy', speed: 1, capture: !!values.capture });
  const rows = careers.map(growth);
  if (values.capture) writeFileSync(values.capture, JSON.stringify(careers.map(c => c.runs.map(r => r.result))), { flag: 'wx' });
  return rows;
}
const all = await measure();
console.log('First worn (run@stage), final worn counts in order', TIER_NAMES.join(' '));
console.log('Dry runs per stretch (median/worst), within each band and across the whole career');
console.log('Player | Runs | All |', bands.map(n => n + '-' + (n + 9)).join(' | '), '| First worn | End | Coins');
const band = (n: number) => all.map(c => c.runs.filter(r => r.stage >= n && r.stage < n + 10));
for (const [i, c] of all.entries()) {
  console.log([c.player, c.runs.length, stats(stretches(c.runs)), ...bands.map(n => stats(stretches(band(n)[i]!))), c.first.join(' '), c.end.join(' '), c.coins].join(' | '));
}
console.log('Stages | All stretches | Player longest | Mean active tier sum entering battle');
for (const n of [...bands, 0]) {
  const groups = n ? band(n) : all.map(c => c.runs), runs = groups.flat();
  const gaps = groups.map(stretches);
  console.log([n ? n + '-' + (n + 9) : '1-50', stats(gaps.flat()), stats(gaps.map(g => Math.max(0, ...g))),
    (runs.reduce((sum, r) => sum + r.strength, 0) / runs.length).toFixed(2)].join(' | '));
}
