/**
 * node --import tsx tools/bots/cardsRun.ts sample | families | cards STAGE | greedy
 * Use cards 6, cards 16 and cards 41, then pipe those rows plus families to greedy.
 * Pipe cards rows to summary for the extremes, mean and rarity-band counts.
 * Optional shard 0/2 or 1/2. Pass only=id,id or seeds=n,n to retest changed cases.
 * Every row is JSON. Cards mode caches the matching no-pick control per loadout.
 */
import type { CardDef, CardId, FamilyId, RunConfig, SimEvent, SimState, WeaponId } from '../../src/contracts';
import { CARDS, CROWD_ONLY, DRAFT, FAMILIES, familyCounts, gunWeapon, PLAN_FAMILY, purpose, SET_DEFS, STARTERS, TUNING, WEAPONS } from '../../src/data';
import { tierOf } from '../../src/meta/items';
import { runConfig } from '../../src/meta';
import { createSimWith } from '../../src/sim';
import { draft } from '../../src/sim/draft';
import { collect, type Sample } from './evenPlan';
import { score, withGun } from './evenMeasure';
import { sensible } from './policy';

const cards = new Map(CARDS.map(c => [c.id, c]));
const get = (id: string) => cards.get(id)!;
const colour = (id: WeaponId) => WEAPONS.find(w => w.id === id)!.colour;
const final = TUNING.waves - 1;
const overflow = get('spare-plain').effect;
const overflowDamage = overflow.kind === 'stat' ? overflow.amount : 1;
const stages = [2, 4, 6, 7, 9, 12, 16, 19, 22, 25, 28, 30, 32, 37, 41, 45, 49];
const configOf = ({ save, stage, seed }: Sample) => runConfig(save, { stage, seed, endless: false });
const log = (value: unknown) => console.log(JSON.stringify(value));
const [mode = 'sample', ...args] = process.argv.slice(2);
const [shard = 0, count = 1] = (args.find(a => a.includes('/')) ?? '0/1').split('/').map(Number);
const mine = (_: unknown, i: number) => i % count === shard;

const selection = (name: string) => args.find(a => a.startsWith(name + '='))?.slice(name.length + 1).split(',');
const only = selection('only'), seeds = selection('seeds');
const selected = (shot: Sample) => !seeds || seeds.includes(String(shot.seed));

function audit(s: Readonly<SimState>, offers: readonly CardId[]) {
  const list = offers.map(get), held = familyCounts(s.cards);
  const live = list.filter(c => s.wave < final || !CROWD_ONLY.has(c.id));
  const wanted = FAMILIES.find(f => f.id === s.plan && held[f.id] < f.steps[1]!.at);
  const missing = s.config.loadout.filter(w => {
    const own = colour(w), rank = s.weapons.find(x => x.weapon === w)?.rank ?? 0;
    return rank === TUNING.fusion.rank - 1 && !s.weapons.some(x => colour(x.weapon) === own && x.rank >= TUNING.fusion.rank)
      && s.weapons.some(x => colour(x.weapon) !== own && x.rank >= TUNING.fusion.rank);
  });
  return {
    mixed: new Set(live.map(purpose)).size >= 2,
    triple: offers.length >= 3 && new Set(list.map(purpose)).size === 1,
    dead: list.length - live.length,
    plan: wanted ? Number(list.some(c => c.family === wanted.id)) : null,
    rank: missing.length ? Number(missing.some(w => offers.includes('rank-' + w))) : null,
  };
}

interface Options { force?: CardDef | null; spend?: boolean; greedy?: ReadonlyMap<string, number> }
function play(config: RunConfig, { force, spend, greedy }: Options = {}) {
  const events: SimEvent[] = [];
  const sim = createSimWith({
    ...draft,
    open(r, visitor) {
      if (force !== undefined && r.state.wave < 3) return;
      // Replace the first crossroads by one free card or nothing, with no skip heal.
      if (force !== undefined && visitor === 'crossroads' && r.state.wave === 3) {
        if (force) {
          r.state.phase = 'draft';
          r.state.draft = { level: r.state.level, offers: [force.id], worth: 1, visitor };
          draft.command(r, { kind: 'pick', card: force.id });
        }
      } else draft.open(r, visitor);
    },
    command(r, command) {
      draft.command(r, command);
      const state = r.state;
      if (state.wave !== final || state.draft || !state.picksOwed) return;
      waiting = state.picksOwed;
      // Counterfactual only. Spend in normal bundles at the same stop before nextWave.
      if (spend) while (state.picksOwed) {
        draft.open(r);
        const next = r.state.draft;
        if (next) draft.command(r, { kind: 'pick', card: sensible(state, next.offers) });
      }
    },
  })(config);
  const s = sim.state, picks: string[] = [], offers: ReturnType<typeof audit>[] = [];
  let idle = 0, tail = 0, seen = 0, waiting = 0, bossTicks = 0, seq = 0;
  sim.send({ kind: 'auto-aim', tick: 0, seq: seq++, enabled: true });
  for (let step = 0; step < 60000; step++) {
    if (s.phase === 'won' || s.phase === 'lost') break;
    if (s.draft) {
      const d = s.draft;
      if (!d.visitor) offers.push(audit(s, d.offers));
      const card = greedy && !d.visitor ? strongest(s, d.offers, greedy) : sensible(s, d.offers);
      picks.push(card);
      sim.send({ kind: 'pick', tick: s.tick, seq: seq++, card });
    } else {
      if (s.wave === final) {
        seen++;
        if (!s.enemies.count && !s.threats.length) { idle++; tail++; } else tail = 0;
      }
      if (s.wave > final) bossTicks++;
    }
    sim.step();
    sim.drainEvents(events);
    events.length = 0;
  }
  const r = sim.result();
  if (!r) throw Error('Run did not end for seed ' + config.seed);
  return { stage: config.stage, seed: config.seed, win: +r.won, boss: 1 - (r.bossLeft ?? 1), progress: score(r),
    hp: r.hp / r.maxHp, wave: r.wavesCleared, bossTicks, idle, tail, seen, waiting, picks, offers };
}

if (mode === 'sample') {
  for (const player of [1, 2].filter(mine)) {
    for (const shot of collect({ player, from: 2, to: args.includes('early') ? 25 : stages.at(-1)! })) if (selected(shot) && stages.includes(shot.stage) && (!args.includes('late') || shot.stage > 25)) {
      const config = configOf(shot), row = play(config);
      const spent = row.waiting ? play(config, { spend: true }) : null;
      log({ ...row, spent: spent && [spent.win, spent.boss, spent.bossTicks] });
    }
  }
}

// Give both arms the same weapon, unlocked prerequisites and starter state.
// Side weapons and recipe ranks are fixtures, even on early saves that can't yet own them.
function fitted(shot: Sample, card: CardDef): RunConfig {
  const e = card.effect, required = card.needs?.weapons ?? [];
  const parts = card.needs?.colours?.map(c => WEAPONS.find(w => w.id !== 'popgun' && w.colour === c)!.id);
  const want = parts ?? required;
  const original = configOf(shot), main = want[0] ?? original.loadout[0]!;
  const set = SET_DEFS.find(d => gunWeapon(d.id, 0) === main || gunWeapon(d.id, 1) === main);
  const gun = set && withGun(shot.save, `${set.id}-${gunWeapon(set.id, 0) === main ? 0 : 1}`, tierOf(shot.save.worn.gun) || 1);
  const base = gun ? configOf({ ...shot, save: gun }) : original;
  const loadout = [...new Set([...want, ...base.loadout])].slice(0, base.loadout.length);
  if (e.kind === 'build') {
    if (loadout.includes(e.weapon)) loadout.splice(loadout.indexOf(e.weapon), 1);
    loadout.push(e.weapon);
  }
  const ready = loadout.slice(1).filter(w => e.kind !== 'build' || w !== e.weapon).map(weapon => ({ weapon, rank: 1 }));
  const start: string[] = [];
  for (const w of want) {
    const rank = parts ? TUNING.fusion.rank : want.length > 1 ? DRAFT.pairRank : 1;
    for (let i = 1; i < rank; i++) start.push('rank-' + w);
  }
  if (card.needs?.burning) start.push('burn-rounds');
  if (card.needs?.slowing) start.push('ice-rounds');
  if (card.needs?.blasts) start.push('blast-rounds');
  if (['ice-shards', 'thermal-debt'].includes(card.id)) start.push('ice-coffin');
  return { ...base, loadout, ready, start };
}

// Keep the normal progress score. Also distinguish two victories by boss speed and city health.
function margin(r: ReturnType<typeof play>) {
  return r.progress + r.win * (0.1 * r.hp + 0.2 * 1800 / (1800 + r.bossTicks));
}
if (mode === 'cards') {
  const stage = Number(args[0]);
  if (!Number.isInteger(stage) || stage < 1 || stage > 50) throw Error('Use cards STAGE, for example cards 6');
  const shot = collect({ player: 1, from: stage, to: stage }).filter(selected).at(-1);
  if (!shot) throw Error('No save with that stage and seed');
  const controls = new Map<string, ReturnType<typeof play>>();
  const groups = new Map<string, CardDef[]>();
  for (const c of CARDS) {
    const key = JSON.stringify(fitted(shot, c));
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(c);
  }
  // Interleave expensive loadouts between workers. Each neutral is played once per worker.
  let index = 0;
  for (const [key, group] of groups) for (const c of group) {
    if (!mine(c, index++) || (only && !only.includes(c.id))) continue;
    const config = JSON.parse(key) as RunConfig;
    if (!controls.has(key)) controls.set(key, play(config, { force: null }));
    const neutral = controls.get(key)!;
    if (neutral.wave < 3) {
      log({ stage, seed: config.seed, id: c.id, skipped: 'lost before the crossroads' });
      continue;
    }
    const trial = play(config, { force: c });
    log({ stage, seed: config.seed, id: c.id, rarity: c.rarity, base: neutral.progress, progress: trial.progress,
      gain: margin(trial) - margin(neutral), boss: trial.boss - neutral.boss, win: trial.win - neutral.win });
  }
}

const extras: Record<FamilyId, CardId[]> = {
  fire: ['kindling', 'fire-line', 'burn-rounds', 'kindling'],
  ice: ['shatter', 'ice-rounds', 'power-freeze', 'shatter'],
  shock: ['fast-loader', 'power-rush', 'power-chain', 'shock-rounds'],
  blast: ['power-echo', 'wide-blast', 'power-pull', 'blast-rounds'],
  swarm: ['reserve-rack', 'hunter', 'escort', 'opening-salvo'],
  force: ['sharp-lock', 'ricochet', 'execute', 'giant-hunter'],
  city: ['scavenger', 'repair', 'bomb-heal', 'spare-heart'],
};
if (mode === 'families') {
  for (const player of [1, 2].filter(mine)) {
    const pool = collect({ player, from: 6, to: 37 });
    for (const stage of [6, 16, 25, 37]) {
      const shot = pool.filter(p => p.stage === stage)[1]!;
      for (const { id } of FAMILIES) for (const at of [3, 6]) {
        if (only && !only.includes(id)) continue;
        const start = [...STARTERS[id], ...extras[id]].slice(0, at);
        const { progress, boss, win, hp, wave, bossTicks } = play({ ...configOf(shot), start });
        log({ stage, player, id, at, progress, boss, win, hp, wave, bossTicks });
      }
    }
  }
}

// A one-decision greedy search. Use the measured marginal gains, including a
// milestone or a recipe this rank opens, without seeing the next random draw.
function strongest(s: Readonly<SimState>, offers: readonly string[], gains: ReadonlyMap<string, number>) {
  const held = familyCounts(s.cards), worth = s.draft!.worth;
  const value = (id: string) => {
    const card = get(id), e = card.effect;
    let fit = Math.min(worth, card.maxCopies - s.cards.filter(x => x === id).length), unlock = 0;
    if (e.kind === 'rank') {
      const rank = s.weapons.find(x => x.weapon === e.weapon)!.rank;
      fit = Math.min(fit, WEAPONS.find(w => w.id === e.weapon)!.ranks.length - rank);
      if (rank < TUNING.fusion.rank && rank + fit >= TUNING.fusion.rank) {
        for (const w of s.weapons) if (w.rank >= TUNING.fusion.rank && colour(w.weapon) !== colour(e.weapon)) {
          const fusion = CARDS.find(c => c.needs?.colours?.includes(colour(e.weapon)) && c.needs.colours.includes(colour(w.weapon)))!;
          if (!s.cards.includes(fusion.id)) unlock = Math.max(unlock, gains.get(fusion.id) ?? 0);
        }
      }
    }
    const spare = gains.get('spare-plain') ?? 0;
    let v = fit * (gains.get(id) ?? 0) + (worth - fit) * spare + unlock;
    if (card.family) {
      const n = held[card.family];
      for (const at of [3, 6]) if (n < at && n + worth >= at) v += gains.get(card.family + at) ?? 0;
      if (s.plan === card.family) v += spare * worth * PLAN_FAMILY.damage / overflowDamage;
    }
    return v;
  };
  return offers.reduce((best, id) => value(id) > value(best) ? id : best);
}

if (mode === 'greedy' || mode === 'summary') {
  // Feed the JSON lines from cards and families on stdin. Don't replay the controls.
  const { readFileSync } = await import('node:fs');
  const rows: { id: string; gain: number; progress: number; at?: number; skipped?: string }[] = readFileSync(0, 'utf8').trim().split('\n').map(line => JSON.parse(line));
  const gains = new Map<string, number>();
  const average = (ns: number[]) => ns.reduce((a, b) => a + b, 0) / Math.max(1, ns.length);
  for (const c of CARDS) gains.set(c.id, average(rows.filter(r => !r.skipped && r.id === c.id).map(r => r.gain)));
  if (mode === 'summary') {
    // Visitors change the price, route or offers. Spares are a conversion,
    // not competing choices. Both stay in the raw trial output.
    for (const rarity of ['common', 'rare', 'epic', 'legendary']) {
      const measured = CARDS.filter(c => c.rarity === rarity && !c.spare && !c.visitor && rows.some(r => r.id === c.id && !r.skipped))
        .map(c => ({ id: c.id, gain: gains.get(c.id)! })).sort((a, b) => b.gain - a.gain);
      const mean = average(measured.map(c => c.gain));
      log({ rarity, cards: measured.length, mean, strongest: measured[0], weakest: measured.at(-1),
        within: measured.filter(c => c.gain >= mean / 1.6 && c.gain <= mean * 1.6).length });
    }
  }
  if (mode === 'greedy') for (const f of FAMILIES) for (const at of [3, 6]) {
    const atStep = rows.filter(r => r.at === at);
    gains.set(f.id + at, average(atStep.filter(r => r.id === f.id).map(r => r.progress)) - average(atStep.map(r => r.progress)) + (gains.get('spare-plain') ?? 0));
  }
  if (mode === 'greedy') for (const player of [1, 2].filter(mine)) {
    for (const shot of collect({ player, from: 6, to: 41 })) if (selected(shot) && [6, 7, 9, 12, 16, 19, 22, 25, 28, 30, 37, 41].includes(shot.stage)) {
      const config = configOf(shot), r = play(config, { greedy: gains });
      log({ stage: r.stage, seed: r.seed, win: r.win, progress: r.progress, boss: r.boss, margin: margin(r), picks: r.picks, weapons: config.loadout });
    }
  }
}
