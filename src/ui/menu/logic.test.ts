import { buildDef, gunInfo } from '../../meta/guns';
import { infoFor } from '../../meta/info';
import { newSave } from '../../meta/save';
import { apply } from '../../meta/actions';
import { describe, expect, it } from 'vitest';
import { type ItemKey, type MetaInfo, type Save } from '../../contracts';
import { ITEMS, itemKey, nameAt, SCAR, STAGES, tiersOf, TIER_NAMES } from '../../data';
import { bagGains, bagRows, betterFind, fitHint, huntStage, levelView, mergeView, newParts, pieceView, saleView, setBonuses, specialRecipe, suggestion, tierText } from './inventory';
import { beatenBy, bossProgress, crateQueue, frontier, landing, openTabs, patrolOffer, runHeading, seenId, stageBoss, stageBossTraits, stageName, tierOpened, unseenGuns, waits, type Known } from './logic';

const save = newSave(), empty = save.worn;
const features = { crates: false, gun: false, orders: false, heroes: false, turrets: false, patrol: false, endless: false, colour: false, ascension: false };
const max = { level: 60, max: 60, cost: null, most: { levels: 0, cost: 0 }, now: '+59', after: '+59', top: '+59', item: null, better: null, refund: 0 };
const slots = { gun: max, pack: max, armour: max, core: max, helmet: max, glove: max };
const stages = (open: number) => STAGES.map(({ id }) => ({ id, open: id <= open, won: id < open, best: 0, gun: null, stars: [] }));

function known(overrides: Partial<MetaInfo> = {}, progress: Partial<Save> = {}): Known {
  const state = { ...save, ...progress };
  return { save: state, info: { ...infoFor(state), slots, features, next: { text: 'Win stage 1', have: 0, need: 1 }, ...overrides } };
}
function inventory(bag: Save['bag'], gun: Save['worn']['gun'], worn: Partial<Save['worn']> = {}, won = 3): Known {
  const state = { ...save, runs: 4, stagesWon: STAGES.slice(0, won).map(d => d.id), coins: 500, bag, worn: { ...empty, ...worn, gun }, guns: ['rook-0'] } satisfies Save;
  return { save: state, info: infoFor(state) };
}
const entry = (item: ItemKey, count = 1, worn = false, merges = false) => ({ item, count, worn, spare: count - Number(worn), merges, price: 5 });

describe('campaign limits', () => {
  it('announces a new tier on the first win only', () => {
    const trophy = (stage: number) => ({ kind: 'trophy', id: String(stage), title: 'Boss trophy', text: '' } as const);
    const state = known({}, { stagesWon: [1, 2, 3] });
    expect(tierOpened(state, [trophy(3)])).toBe('Tier B is open: merge again!');
    expect(tierOpened(state, [])).toBeNull();
    expect(tierOpened(known({}, { stagesWon: [1, 2] }), [trophy(2)])).toBeNull();
  });

  it('keeps the owned tier but uses the active bonus, text and perks', () => {
    const { limits } = known({}, { stagesWon: [1, 2, 3] }).info;
    const v = pieceView('rook-armour:6', null, limits), active = pieceView('rook-armour:3');
    expect(v).toMatchObject({ tierName: 'SS', works: 3, bonus: active.bonus, text: active.text, next: active.next, perks: active.perks });
  });

  it('waits to suggest an upgrade or warn about a lost merge until the tier opens', () => {
    const gun = 'rook-0:3';
    const at = (wins: number) => {
      const state: Save = { ...save, stagesWon: STAGES.slice(0, wins).map(s => s.id), runs: 6, coins: 0, bag: { [gun]: 3 }, worn: { ...empty, gun } };
      return { save: state, info: infoFor(state) };
    };
    const before = at(5), after = at(6);
    expect(mergeView(before, gun)).toMatchObject({ have: 3, canMerge: false, opensAt: 6, warning: null });
    expect(suggestion(before).kind).toBe('wait');
    expect(saleView(before.info, gun, 1)?.warning).toBe('');
    expect(mergeView(after, gun)).toMatchObject({ have: 3, canMerge: true, opensAt: null });
    expect(saleView(after.info, gun, 1)?.warning).toContain('ready merge');
    expect(after.info.merges).toBe(1);
    expect(suggestion(after).kind).toBe('upgrade');
  });
});

describe('the boss remembers', () => {
  it('celebrates the first meeting without a previous marker', () => {
    expect(bossProgress({ left: .38, before: null, scar: .19 })).toEqual({
      felt: true,       line: '38% left. Next time it starts at 81%.', start: 'Starts at 81%', badge: 'Closest yet', best: null,
    });
  });
  it('compares unrounded finishes and keeps the old mark even when beaten', () => {
    expect(bossProgress({ left: .373, before: .374, scar: .31 })).toMatchObject({
      badge: 'Closest yet', best: 'Previous best: 37% left', line: '37% left. Next time it starts at 69%.',
    });
    for (const left of [.21, .28]) expect(bossProgress({ left, before: .21, scar: .44 })).toMatchObject({
      badge: '', best: 'Previous best: 21% left', start: 'Starts at 56%',
    });
  });
  it('does not call a scratch progress', () => {
    expect(bossProgress({ left: .997, before: null, scar: .001 })).toMatchObject({ felt: false, badge: '', line: 'Hardly a scratch yet. Get stronger and come back.' });
  });
  it('shows the capped starting health and never rounds a surviving boss down to zero', () => {
    expect(bossProgress({ left: .001, before: .1, scar: SCAR.most }).line).toBe('1% left. Next time it starts at 40%.');
  });
});

describe('pages', () => {
  it('opens features independently', () => {
    expect(openTabs(known())).toEqual(['items', 'home']);
    expect(openTabs(known({ features: { ...features, heroes: true } }))).toEqual(['items', 'robots', 'home']);
    expect(openTabs(known({ features: { ...features, turrets: true, crates: true, orders: true } }))).toEqual(['items', 'wall', 'home', 'crates', 'goals']);
  });
  it('marks new items until inspected without marking things that only cost coins', () => {
    const bag = [entry('rook-0:1')];
    expect(waits(known({ bag }), 'rusty', 0)).toBe(true);
    expect(waits(known({ bag, affordable: { slots: ['gun'], turrets: [] } }, { seen: ['gun-rook-0'] }), 'rusty', 0)).toBe(false);
  });
  it('keeps weapon news separate from bag pieces', () => {
    const progress = { ...save, guns: ['rook-0', 'isla-1', 'nix-1'], bag: { 'rook-0:1': 1, 'isla-1:1': 1 }, seen: ['gun-rook-0'] } as const;
    const info = { guns: gunInfo(progress) };
    expect(unseenGuns(known(info, progress)).map(g => g.name)).toEqual(['Icebox Lamp']);
    expect(waits(known(info, progress), 'rusty', 0)).toBe(true);
    expect(waits(known(info, { seen: [...progress.seen, 'gun-isla-1'] }), 'rusty', 0)).toBe(false);
  });
  it('opens a waiting chest first, and saves the best for last', () => {
    const state = known({ features: { ...features, crates: true, orders: true } }, {
      seen: [seenId('crates'), seenId('orders')], crates: { prime: 1, salvage: 2 },
    });
    expect(landing(state, 'rewards', 'goals', 0)).toBe('crates');
    expect(crateQueue(state.save)).toEqual(['salvage', 'salvage', 'prime']);
  });
});

describe('weapons and growth', () => {
  it('uses the kind of each key, keeping all types distinct', () => {
    const guns = gunInfo(save);
    expect(guns).toHaveLength(21);
    expect(new Set(guns.map(g => g.type)).size).toBe(21);
    for (const gun of guns) {
      const item = ITEMS.find(i => i.kind === gun.gun)!;
      for (const tier of tiersOf(item)) {
        const v = pieceView(itemKey(gun.gun, tier));
        expect(tierText(v, tier)).toBe(buildDef(gun.gun).steps[tier - 1]!.text);
        expect(v).toMatchObject({ name: nameAt(item, tier), type: gun.type, word: gun.word.toUpperCase(), text: item.focus.text[tier - 1] });
        expect(v.next).toBe(tier === 9 ? null : `At ${TIER_NAMES.at(tier)}: ${item.focus.text.at(tier)}`);
        expect(v.perks.map(p => p.text)).toEqual(item.perks.map(p => p.text));
      }
    }
  });
  it('previews the highest shared tier even when the best two differ', () => {
    const bag = { 'rook-0:5': 1, 'rook-1:4': 1 } as const;
    const locked = inventory(bag, 'rook-0:5').info.specials[0]!;
    expect(specialRecipe(locked)).toEqual({ labels: ['Rocket S', 'Boulder A'], needs: 'Both at tier A or better', inputs: [], output: null });
    const state = inventory({ ...bag, 'rook-0:4': 1 }, 'rook-0:5', {}, 6);
    expect(inventory({ ...bag, 'rook-0:4': 1 }, 'rook-0:5', {}, 5).info.specials[0]!.ready).toBeNull();
    const recipe = specialRecipe(state.info.specials[0]!);
    expect(recipe).toMatchObject({ inputs: ['rook-0:4', 'rook-1:4'], output: 'rook-2:4' });
    const after = apply(state.save, { kind: 'fuse', set: 'rook', tier: 4 })!;
    // The better one stays in his hands.
    expect(after.worn.gun).toBe('rook-0:5');
    expect(after.bag).toEqual({ 'rook-0:5': 1, 'rook-2:4': 1 });
  });
  it('grows when a worn weapon merges and keeps the rank after a swap', () => {
    const before = inventory({ 'rook-0:1': 3, 'juno-0:1': 1 }, 'rook-0:1');
    const after = apply(before.save, { kind: 'merge', item: 'rook-0:1' })!;
    expect(infoFor(after).form).toEqual({ name: 'Tin Rocket Rusty', form: 2, needs: 3 });
    const swapped = apply(after, { kind: 'wear', slot: 'gun', item: 'juno-0:1' })!;
    expect(infoFor(swapped).form).toEqual({ name: 'Tin Laser Rusty', form: 2, needs: 3 });
  });
  it('snaps new tiers from B up, including several at once, without replaying swaps', () => {
    const before: Save['worn'] = { ...empty, gun: 'juno-0:2', pack: 'nix-pack:1', glove: 'rook-glove:3', helmet: 'hive-helmet:3' };
    const after: Save = { ...save, worn: { ...before, gun: 'rook-0:3', pack: 'nix-pack:2', glove: 'bram-glove:3', helmet: 'hive-helmet:4', core: 'isla-core:3' } };
    const parts = newParts(before, after);
    expect(parts.map(p => p.slot)).toEqual(['gun', 'helmet']);
    expect(newParts(before, { ...after, seen: parts.map(p => p.id) })).toEqual([]);
    expect(newParts(after.worn, { ...save, worn: before })).toEqual([]);
  });
});

describe('one next step', () => {
  const better: MetaInfo['slots'] = { ...slots, gun: { ...max, better: 'juno-0:1' }, armour: { ...max, better: 'nix-armour:2' } };
  const prices: MetaInfo['slots'] = { ...slots, gun: { ...max, level: 4, cost: 20 }, pack: { ...max, level: 1, cost: 10 },
    armour: { ...max, level: 5, cost: 32, now: '+40', after: '+48' } };
  const powerAfter: MetaInfo['powerAfter'] = a => a.kind !== 'level-slot' || a.slot === 'pack' ? null : a.slot === 'gun' ? 104 : 108;

  it('orders first weapon, better items, special, levels, then a merge that costs a last copy', () => {
    const gun = 'rook-0:2';
    const state = inventory({ [gun]: 1, 'rook-1:2': 1, 'juno-0:2': 1 }, gun);
    const info = { ...state.info, slots: better, merges: 4, specials: inventory({ 'rook-0:4': 1, 'rook-1:4': 1 }, 'rook-0:4', {}, 6).info.specials };
    expect(suggestion(known(info)).kind).toBe('first-gun');
    expect(suggestion({ ...state, info: { ...state.info, slots: better } }).title).toBe('Wear 2 better items');
    expect(suggestion({ ...state, info: { ...info, slots: state.info.slots, merges: 0 } })).toMatchObject({ kind: 'special', title: 'Make Volcano' });
    expect(suggestion(state).kind).toBe('level-slot');
    expect(suggestion({ ...state, save: { ...state.save, coins: 0 } })).toMatchObject({ kind: 'upgrade', title: 'Upgrade Tin Rocket to B' });
    expect(suggestion(inventory({ [gun]: 1 }, gun)).kind).toBe('level-slot');
  });
  it('chooses the cheapest useful level and skips refused actions', () => {
    expect(suggestion(known({ slots: prices, powerAfter, power: 100 }, { coins: 50 }))).toMatchObject({
      kind: 'level-slot', slot: 'gun', title: 'Weapon to level 5', cost: 20,
    });
    expect(suggestion(known({ slots: prices, powerAfter: a => a.kind === 'level-slot' && a.slot === 'gun' ? 100 : powerAfter(a), power: 100 }, { coins: 50 }))).toMatchObject({ slot: 'armour' });
  });
  it('gives a shortfall or the next goal at the cap', () => {
    expect(suggestion(known({ slots: prices }, { coins: 8 }))).toMatchObject({ kind: 'wait', text: '2 more coins' });
    expect(suggestion(known())).toMatchObject({ kind: 'wait', title: 'Win stage 1' });
  });
  it('shows every unlocked set bonus', () => {
    expect(setBonuses(known({ sets: [{ set: 'rook', pieces: 2 }, { set: 'juno', pieces: 2 }] }).info)).toHaveLength(2);
    expect(setBonuses(known({ sets: [{ set: 'rook', pieces: 4 }] }).info)[0]!.bonuses.map(b => b.on)).toEqual([true, true]);
    expect(setBonuses(known({ sets: [{ set: 'rook', pieces: 1 }] }).info)).toEqual([]);
  });
});

describe('bag and sheet', () => {
  it('uses the fitted backpack and the armour focus at each preview tier', () => {
    for (const item of ITEMS.filter(i => i.slot !== 'gun')) {
      const v = pieceView(itemKey(item.kind, 1), 'hive-0:2');
      for (const tier of tiersOf(item)) {
        expect(tierText(v, tier)).toBe(pieceView(itemKey(item.kind, tier), 'hive-0:2').text);
      }
    }
  });
  it('matches the held weapon, including either half of a special', () => {
    const core = 'juno-core:1';
    expect(fitHint(known().info, core)).toBeNull();
    expect(fitHint(inventory({ 'hive-0:1': 1 }, 'hive-0:1').info, core)).toBe('Fits Swarm');
    expect(fitHint(inventory({ 'hive-1:1': 1 }, 'hive-1:1').info, core)).toBeNull();
    const both = inventory({ 'hive-2:4': 1 }, 'hive-2:4').info;
    expect(fitHint(both, core)).toBe('Fits Stormcaller');
    expect(fitHint(both, 'hive-helmet:2')).toBe('Fits Stormcaller');
    expect(fitHint(both, 'hive-pack:1')).toBeNull();
  });
  it('prices only spares and warns when a sale costs a merge', () => {
    const core = 'rook-core:2';
    const { info } = inventory({ [core]: 4 }, null, { core });
    expect(saleView(info, core, 1)).toEqual({ coins: info.bag[0]!.price, warning: '' });
    expect(saleView(info, core, 3)).toEqual({ coins: info.bag[0]!.price * 3, warning: expect.stringContaining('merge') });
    expect(saleView(info, core, 4)).toBeNull();
    expect(saleView(inventory({ [core]: 1 }, null, { core }).info, core, 1)).toBeNull();
  });
  it('counts weapons across tiers and protects a ready special even at SSS', () => {
    const gun = 'rook-0:7';
    const sale = (rest: Save['bag']) => saleView(inventory({ [gun]: 2, ...rest }, null).info, gun, 2)!;
    expect(sale({}).warning).toContain('last Thunder Rocket');
    expect(sale({ 'rook-0:2': 1 }).warning).toBe('');
    expect(sale({ 'rook-0:2': 1, 'rook-1:7': 1 }).warning).toContain('merge');
  });
  it('sorts spare copies by tier then place without changing info', () => {
    const bag = [entry('rook-glove:2'), entry('nix-core:7', 1, true), entry('juno-pack:2', 3, true), entry('rook-armour:5')];
    const rows = bagRows(known({ bag }).info);
    expect(rows.map(b => [b.item, b.spare])).toEqual([['rook-armour:5', 1], ['juno-pack:2', 2], ['rook-glove:2', 1]]);
    expect(bag[0]!.item).toBe('rook-glove:2');
  });
  it('keeps all perk lines including multiple unlocks at one tier', () => {
    for (const item of ITEMS) for (const tier of tiersOf(item)) {
      const v = pieceView(itemKey(item.kind, tier));
      expect(v.perks).toEqual(item.perks.map(p => ({ letter: TIER_NAMES[p.tier - 1], open: p.tier <= tier, text: p.text })));
    }
    expect(pieceView('rook-armour:3')).toMatchObject({ name: 'Brick Vest', bonus: '+45 city health' });
    expect(pieceView('rook-armour:4').name).toBe('Castle Plate');
    expect(['rook-0:3', 'rook-0:4', 'rook-0:7', 'rook-0:8', 'rook-0:9'].map(k => pieceView(k as ItemKey).name)).toEqual(['Tin Rocket', 'Boom Rocket', 'Thunder Rocket', 'Old Faithful', 'Old Faithful']);
    expect(levelView(known({ slots: { ...slots, armour: { ...max, level: 5 } } }).info, 'armour').next?.level).toBe(15);
  });
  it('uses the exact two inputs from the rules and keeps the opened kind', () => {
    const state = inventory({ 'rook-0:1': 1, 'nix-core:1': 1, 'juno-core:1': 1, 'rook-core:1': 2 }, 'rook-0:1', { core: 'nix-core:1' });
    expect(mergeView(state, 'juno-core:1')).toEqual({
      inputs: ['juno-core:1', 'rook-core:1', 'rook-core:1'], output: 'juno-core:2', canMerge: true, have: 4, need: 3, opensAt: null, warning: null,
    });
    expect(mergeView(state, 'rook-0:1')).toMatchObject({ canMerge: false, have: 1, warning: null });
    expect(mergeView(state, 'rook-0:7')).toBeNull();
  });
  it('warns before selling one of two plain materials or the only ready star target', () => {
    const key = 'rook-core:9', plain = 'juno-core:9';
    const state = (n: number) => known({}, { stagesWon: STAGES.map(s => s.id), bag: { [key]: 1, [plain]: n }, mythicStars: { [key]: [1] } });
    const { info } = state(2);
    expect(saleView(info, plain, 1)?.warning).toContain('ready merge');
    expect(saleView(info, key, 1, 1)?.warning).toContain('ready merge');
    expect(saleView(state(1).info, plain, 1)?.warning).not.toContain('ready merge');
    expect(saleView(state(5).info, plain, 1)?.warning).not.toContain('ready merge');
    expect(mergeView(state(2), key)).toMatchObject({ have: 2, need: 2, canMerge: true });
  });

  it('warns for worn ingredients, never the piece being upgraded', () => {
    const state = inventory({ 'rook-0:1': 1, 'nix-core:1': 1, 'rook-core:1': 2 }, 'rook-0:1', { core: 'nix-core:1' });
    expect(mergeView(state, 'rook-core:1')?.warning).toContain('wears');
    expect(mergeView(state, 'nix-core:1')?.warning).toBeNull();
  });
  it('shows both risks when the last copy is equipped', () => {
    const state = inventory({ 'rook-0:1': 1, 'juno-0:1': 2 }, 'rook-0:1');
    expect(mergeView(state, 'juno-0:1')?.warning).toMatch(/equipped.*last copy/);
  });
  it('warns for the last copy even when both spares are spent, but counts other tiers', () => {
    const plan = (extra: Save['bag']) => mergeView(inventory({ 'rook-0:1': 1, 'juno-0:1': 2, ...extra }, 'rook-0:1'), 'rook-0:1');
    expect(plan({})?.warning).toContain('last copy');
    expect(plan({ 'juno-0:2': 1 })?.warning).toBeNull();
    expect(plan({ 'juno-0:1': 3 })?.warning).toBeNull();
  });
  it('counts only net additions to the bag, best last', () => {
    expect(bagGains([entry('rook-0:3'), entry('juno-core:1', 3)], [entry('rook-0:3', 3), entry('juno-core:2')]))
      .toEqual([{ item: 'juno-core:2', count: 1 }, { item: 'rook-0:3', count: 2 }]);
  });
  it('offers to wear a better find only while it is still in the bag', () => {
    const state = known({ bag: [entry('rook-0:3'), entry('juno-core:2', 1, true)] }, { guns: ['rook-0'], worn: { ...save.worn, gun: 'rook-0:2' } });
    expect(betterFind({ ...state, save }, ['rook-0:3'])).toBeUndefined();
    expect(betterFind(state, ['juno-core:2'])).toBeUndefined();
    expect(betterFind(state, ['rook-0:3', 'juno-core:2'])).toBe('rook-0:3');
  });
  it('finds the latest open hunt, or none', () => {
    const { info } = known({ stages: stages(7) });
    expect(huntStage(info, 'rook')).toBe(7);
    expect(huntStage(info, 'juno')).toBe(2);
    expect(huntStage(known().info, 'bram')).toBe(0);
  });
});

describe('stages', () => {
  it('points at the first stage not won', () => { expect(frontier(known({ stages: stages(3) }))).toBe(3); });
  it('has a name for any stage, and a boss only where there is one', () => {
    expect(stageName(1)).toBe(STAGES[0]!.name);
    expect(stageName(99)).toBe('Stage 99');
    expect(stageBoss(99)).toBeNull();
    expect(stageBossTraits(1)).toEqual([]);
    expect(stageBossTraits(11)).toEqual([{ name: 'Orbit', text: 'Never stands still' }]);
    expect(stageBossTraits(30).map((t) => t.name)).toEqual(['Learning', 'Countdown']);
  });
  it('reports the actual final boss health and leaves earlier and endless losses alone', () => {
    const run = { won: false, wavesCleared: 14, config: { stage: 1, endless: false } };
    expect(runHeading({ ...run, wavesCleared: 4 }).title).toBe('Wave 5');
    expect(runHeading({ ...run, bossLeft: null }).title).toBe('Wave 15');
    expect(runHeading({ ...run, bossLeft: .38 })).toEqual({ title: 'The city fell', line: 'Ironjaw is still standing at 38%' });
    expect(runHeading({ ...run, bossLeft: .001 }).line).toContain('at 1%');
    expect(runHeading({ ...run, config: { stage: 1, endless: true }, wavesCleared: 29 }).title).toBe('Wave 30');
    expect(runHeading({ ...run, won: true, wavesCleared: 15 })).toEqual({ title: 'City saved', line: 'Ironjaw destroyed' });
  });
});

describe('what beat the player', () => {
  it('names the worst threat and what answers it, and counts every boss as one', () => {
    expect(beatenBy({ hurtBy: { hulk: 60, scout: 30, bomb: 10 } })).toEqual({ name: 'Hulks', percent: 60, helps: ['force', 'fire'] });
    expect(beatenBy({ hurtBy: { rivetmaw: 40, boss: 20, scout: 40 } })).toMatchObject({ name: 'Boss attacks', percent: 60 });
    expect((['spring-box', 'triplets', 'nest-egg'] as const).map(id => beatenBy({ hurtBy: { [id]: 9 } })!.name)).toEqual(['Spring Boxes', 'Triplets', 'Nest Eggs']);
    expect([beatenBy({ hurtBy: {} }), beatenBy({})]).toEqual([null, null]);
  });
});

it('shows only claimable patrol returns and uses the actual upgrade price', () => {
  const offer = (coins: number, battles = 0, cost: number | null = 25) => patrolOffer(known({
    features: { ...features, patrol: true },
    slots: { ...slots, gun: { ...max, level: 2, cost } },
    patrol: () => ({ coins, battles, full: false, perHour: 12 }),
  }, { patrolSince: 1, worn: { ...empty, gun: 'rook-0:1' }, coins: 20 }), 500);
  expect(offer(4)).toBeNull();
  expect(offer(5)).toEqual({ coins: 5, upgrade: { level: 3, cost: 25 } });
  expect(offer(12, 1)).toBeNull();
  expect(offer(12, 0, null)).toEqual({ coins: 12, upgrade: null });
});
