import { ITEM_TIERS, SETS, SLOTS, type CreateSim, type GunId, type ItemTier, type Meta, type MetaAction, type RunResult, type Save, type Speed, type WeaponId } from '../../src/contracts';
import { FIRST_GUNS, FORMS, gunId, gunParts, HERO, itemKey, MERGE, setsAt, STAGES, TIER_NAMES } from '../../src/data';
import { chosenGoal } from '../../src/data/goal';
import { createMeta } from '../../src/meta';
import { handMerge, pieces, tierOf } from '../../src/meta/items';
import { buildDef, heldGun } from '../../src/meta/guns';
import { simulate, type Bot, type Trace } from './play';

/** The weapon a simulated player likes best, and the one to start with. */
export interface Plan { readonly first: GunId; readonly gun: GunId }
export const planOf = (player: number): Plan => {
  const n = player - 1, sets = setsAt(1), set = sets[n % sets.length]!, gun = gunId(set, (Math.floor(n / sets.length) % 2) as 0 | 1);
  return { gun, first: FIRST_GUNS.find(g => gunParts(g)[0] === set) ?? FIRST_GUNS[n % FIRST_GUNS.length]! };
};

export interface Run { readonly stage: number; readonly won: boolean; readonly wave: number; readonly coins: number; readonly bought: number; readonly power: number; readonly best: boolean; readonly worn: Save['worn']; readonly left: number; readonly result?: RunResult }
export interface Sample extends Trace, Pick<RunResult, 'won' | 'bossLeft' | 'hurtBy' | 'damageByWeapon' | 'powerDamage' | 'damageByTurret'> {
  stage: number; wave: number; main: WeaponId; build: string; held: string[];
  earned: number; spent: number; bought: number; grown: number;
}
export interface Career {
  readonly samples: Sample[];
  readonly player: number; readonly slugs: { fired: number; hit: number }; readonly plan: Plan;
  readonly runs: Run[]; gunAt?: number; readonly forms: Record<number, number>; specialAt?: number; heroAt?: number; readonly tiers: Partial<Record<ItemTier, number>>;
  readonly wins: Record<number, number>; dry: number; error?: string;
  /** What he owns after the last stage. */
  final?: Save;
}

function buildReady(meta: Meta) {
  if (!meta.info.features.heroes) return;
  for (const { set, ready } of meta.info.heroes) {
    if (ready && !meta.act({ kind: 'build-hero', set })) throw Error('Rejected robot ' + set);
  }
}

function equip(meta: Meta, plan: Plan) {
  for (const crate of ['salvage', 'prime'] as const) while (meta.save.crates[crate]) {
    if (!meta.openCrate(crate)) throw Error('Rejected chest');
  }
  // Bank a rank before merging can use up pieces of a different set.
  buildReady(meta);
  if (meta.info.merges) meta.act({ kind: 'merge-all' });
  meta.act({ kind: 'wear-best' });
  // Follow the gear button through the hand merges that Merge All skips.
  for (let item = handMerge(meta.save); item; item = handMerge(meta.save)) {
    if (!meta.act({ kind: 'merge', item })) throw Error('Rejected gear merge');
  }
  // Special weapons first, then his own weapon goes up with whatever is left over.
  for (const { set, ready } of meta.info.specials) {
    if (ready && ready >= tierOf(meta.save.worn.gun) && !meta.act({ kind: 'fuse', set, tier: ready })) throw Error('Rejected special weapon');
  }
  for (;;) {
    const guns = meta.info.bag.filter(b => pieces.get(b.item)!.slot === 'gun').map(b => b.item);
    const worth = (key: (typeof guns)[number]) => { const { tier, build, kind } = pieces.get(key)!; return tier * 10 + (pieces.get(key)!.set === goal ? 5 : 0) + (build === 2 ? 3 : kind === plan.gun ? 2 : key === meta.save.worn.gun ? 1 : 0); }, goal = chosenGoal(meta.save);
    const best = guns.reduce<(typeof guns)[number] | null>((a, b) => !a || worth(b) > worth(a) ? b : a, null);
    if (!best) break;
    if (best !== meta.save.worn.gun && !meta.act({ kind: 'wear', slot: 'gun', item: best })) throw Error('Rejected weapon');
    const merge = meta.info.mergeOf(best), uses = merge?.uses, { set, build, tier } = pieces.get(best)!;
    if (merge?.opensAt !== null || uses?.length !== MERGE - 1) break;
    // The other weapon of the set is worth more in the special weapon, once it is close.
    if (build !== 2 && tier >= 3 && uses.includes(itemKey(gunId(set, build ? 0 : 1), tier))) break;
    if (!meta.act({ kind: 'merge', item: best })) throw Error('Rejected merge');
  }
  buildReady(meta);
}

export function spend(meta: Meta, plan: Plan, ledger?: { spent: number }): number {
  let bought = 0;
  if (!meta.save.worn.gun && meta.info.features.gun && !meta.act({ kind: 'first-gun', gun: plan.first })) throw Error('Rejected first weapon');
  if (meta.info.features.colour && !meta.save.colour) {
    meta.act({ kind: 'colour', family: plan.first === 'rook-0' ? 'blast' : plan.first === 'juno-0' ? 'fire' : 'force' });
  }
  // GOAL=1: a player who picks the set of his favourite weapon as his goal.
  if (process.env['GOAL'] && !chosenGoal(meta.save)) meta.act({ kind: 'goal', set: gunParts(plan.gun)[0] });
  equip(meta, plan);
  for (;;) {
    const { info, save } = meta, now = info.power;
    const options: { action: MetaAction; score: number; cost: number }[] = [];
    const add = (action: MetaAction, cost: number | null) => {
      if (cost === null || cost > save.coins) return;
      const after = info.powerAfter(action);
      if (after !== null) options.push({ action, cost, score: (after - now) / cost });
    };
    for (const slot of SLOTS) add({ kind: 'level-slot', slot }, info.slots[slot].cost);
    if (info.features.crates) for (const crate of save.stagesWon.length < 10 ? ['salvage', 'prime'] as const : ['prime'] as const) add({ kind: 'buy-crate', crate }, info.crateCost[crate]);
    if (info.features.turrets) {
      const empty = info.pads.findIndex(p => p.opensAt === null && !p.turret);
      const stored = info.turrets.find(t => t.level && t.pad === null);
      if (empty >= 0 && stored) {
        if (!meta.act({ kind: 'place', pad: empty, turret: stored.id })) throw Error('Rejected placement');
        continue;
      }
      for (const { id, level, cost, pad } of info.turrets) {
        if (!level && empty >= 0) add({ kind: 'buy-turret', turret: id }, cost);
        if (pad !== null && !info.pads[pad]!.opensAt) add({ kind: 'level-turret', turret: id }, cost);
      }
    }
    const best = options.sort((a, b) => b.score - a.score)[0];
    if (!best) return bought;
    if (!meta.act(best.action)) throw Error('Rejected purchase ' + JSON.stringify(best.action));
    if (ledger) ledger.spent += best.cost;
    bought++;
    if (best.action.kind === 'buy-crate') equip(meta, plan);
  }
}

export function career(createSim: CreateSim, player: number, length: number, bot: Bot, speed: Speed = 1, slugs = { fired: 0, hit: 0 }, fromStage?: number, watch?: (save: Save, stage: number) => void, capture = false): Career {
  const box = new Map<string, string>(), meta = createMeta({ getItem: (k) => box.get(k) ?? null, setItem: (k, v) => { box.set(k, v); } });
  const plan = planOf(player);
  const c: Career = { player, plan, slugs, samples: [], runs: [], tiers: {}, forms: {}, wins: {}, dry: 0 };
  let dry = 0;
  try {
    for (let i = 1; (fromStage ? c.samples.length < length : i <= length) && !c.wins[STAGES.length]; i++) {
      const stage = meta.info.stages.filter(s => s.open).at(-1)!.id;
      // Warm up naturally so later stages see earned gear, perks and coins.
      if (fromStage && stage < fromStage && i > 1000) throw Error('Could not reach stage ' + fromStage);
      const trace: Trace | undefined = fromStage && stage >= fromStage ? { offered: [], taken: [], seconds: 0 } : undefined;
      watch?.(meta.save, stage);
      const before = meta.save, ledger = { spent: 0 };
      const result = simulate(createSim, bot, meta.runConfig({ seed: player * 1000 + i, stage, endless: false }), speed, trace);
      const { coins, newBest } = meta.finish(result), bought = spend(meta, plan, ledger);
      const wave = result.wavesCleared + Number(!result.won);
      if (trace) {
        const { won, config, cards, bossLeft, hurtBy, damageByWeapon, powerDamage, damageByTurret } = result;
        c.samples.push({ ...trace, stage, wave, won, bossLeft, hurtBy, damageByWeapon, powerDamage, damageByTurret,
          main: config.loadout[0]!, build: config.robot + ' / ' + (heldGun(before) ? buildDef(heldGun(before)!).name : 'base'),
          // Plans and crossroads are choices too, but the sim keeps them outside its card list.
          held: [...new Set([...cards, ...trace.taken])], bought, spent: ledger.spent,
          earned: meta.save.coins - before.coins + ledger.spent, grown: meta.save.form - before.form });
      }
      c.runs.push({ stage, won: result.won, wave, coins, bought, power: meta.info.power, best: newBest || result.won, worn: meta.save.worn, left: meta.save.coins,
        result: capture ? { ...result, config: { ...result.config, effects: [] } } : undefined });
      dry = newBest || result.won ? 0 : dry + 1;
      c.dry = Math.max(c.dry, dry);
      if (result.won) c.wins[stage] ??= i;
      if (meta.save.worn.gun) c.gunAt ??= i;
      if (meta.save.guns.some(gun => gunParts(gun)[1] === 2)) c.specialAt ??= i;
      if (Object.keys(meta.save.heroes).length) c.heroAt ??= i;
      for (let form = 2; form <= meta.save.form; form++) c.forms[form] ??= i;
      const top = tierOf(meta.info.bag[0]?.item ?? null);
      for (const tier of ITEM_TIERS) if (tier <= top) c.tiers[tier] ??= i;
    }
    if (c.wins[STAGES.length]) c.final = meta.save;
  } catch (error) { c.error = error instanceof Error ? error.stack : String(error); }
  return c;
}

const span = (list: readonly (number | undefined)[]) => {
  const a = list.filter((n) => n !== undefined).sort((x, y) => x - y);
  return a.length ? `${a[0]} / ${a[Math.floor(a.length / 2)]} / ${a.at(-1)}` : 'never';
};

export function careerReport(all: readonly Career[], bot: Bot, length: number, speed: Speed): string {
  const ok = all.filter(c => !c.error), column = (pick: (r: Run) => number, i: number) => span(ok.map(c => c.runs[i] && pick(c.runs[i])));
  const fired = ok.reduce((n, c) => n + c.slugs.fired, 0), hit = ok.reduce((n, c) => n + c.slugs.hit, 0);
  const campaign = (group: Career[]) => {
    const wins = group.flatMap(c => c.wins[STAGES.length] ?? []);
    if (!wins.length) return `0 of ${group.length}`;
    const average = wins.reduce((sum, run) => sum + run, 0) / wins.length;
    return `${wins.length} of ${group.length}, in run ${span(wins)} (mean ${average.toFixed(1)})`;
  };
  const lines = [
    `# Simulated careers: ${all.length} players, up to ${length} runs, "${bot}" at x${speed}`, '',
    'Every player starts with an empty save, plays the newest stage, and buys what gives the most power for a coin. Players differ in the weapon they like best. Three numbers are lowest / middle / highest.', '',
    '| | |', '|---|---|',
    `| Wave reached in the first run | ${column(r => r.wave, 0)} |`,
    `| Slugs hitting at least one enemy | ${hit} of ${fired} (${fired ? (100 * hit / fired).toFixed(1) + '%' : 'n/a'}) |`,
    `| First weapon after run | ${span(ok.map(c => c.gunAt))} |`,
    `| Special weapon after run | ${span(ok.map(c => c.specialAt))} |`,
    `| First helper after run | ${span(ok.map(c => c.heroAt))} |`,
    ...HERO.tiers.map(t => `| First item at least tier ${TIER_NAMES[t - 1]} after run | ${span(ok.map(c => c.tiers[t]))} |`),
    ...FORMS.slice(1).map((f, i) => `| ${f.name} after run | ${span(ok.map(c => c.forms[i + 2]))} |`),
    `| Runs among the first 10 with nothing to buy after | ${ok.reduce((n, c) => n + c.runs.slice(0, 10).filter(r => !r.bought).length, 0)} of ${ok.reduce((n, c) => n + Math.min(10, c.runs.length), 0)} |`,
    `| Campaign beaten | ${campaign(ok)} |`,
    ...SETS.flatMap(set => ([0, 1] as const).map(b => gunId(set, b))).map(gun => `| Likes ${buildDef(gun).name} | ${campaign(ok.filter(c => c.plan.gun === gun))} |`),
    `| Longest streak without a new best | ${span(ok.map(c => c.dry))} |`, '',
    '| Run | Stage | Wave reached | Coins | Upgrades bought | Power after |', '|---:|---|---|---|---|---|',
    ...Array.from({ length }, (_, i) => i).filter(i => i < 12 || i % 5 === 4).map(i => `| ${i + 1} | ${column(r => r.stage, i)} | ${column(r => r.wave, i)} | ${column(r => r.coins, i)} | ${column(r => r.bought, i)} | ${column(r => r.power, i)} |`), '',
    '| Stage | Reached | Won | Won in run | Attempts to win |', '|---:|---:|---:|---|---|',
    ...STAGES.map(({ id }) => `| ${id} | ${ok.filter(c => c.runs.some(r => r.stage === id)).length} | ${ok.filter(c => c.wins[id]).length} | ${span(ok.map(c => c.wins[id]))} | ${span(ok.filter(c => c.wins[id]).map(c => c.runs.filter(r => r.stage === id).length))} |`), '',
    ...all.filter(c => c.error).map(c => `- Player ${c.player} stopped: ${c.error}`),
  ];
  return lines.join('\n') + '\n';
}
