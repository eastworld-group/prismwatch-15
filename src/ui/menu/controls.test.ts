import { skillTree } from '../game/skillTree';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Save } from '../../contracts';
import { CARDS, FAMILIES, STAGES } from '../../data';
import { createMeta } from '../../meta';
import { newSave, toText } from '../../meta/save';
import { createGoals } from './goals';
import { familyLine } from '../game/picker';
import { createOpening } from './opening';
import { createCrates } from './crates';
import { itemName } from './inventory';
import { createItems, itemSheet } from './items';
import { createMoment, merge } from './moment';
import type { Ctx } from './parts';
import { weaponSheet } from './rack';
import { createResults } from './results';
import { createStages } from './stage';
import { createSettings } from './settings';
import { wallSheet } from './wall';

// Keep the real buttons and their handlers. Only the browser's element tree is missing.
class ElementStub {
  className = '';
  classList = { add: (name: string) => { this.className += ' ' + name; }, remove() {} };
  disabled = false;
  inert = false;
  dataset: Record<string, string> = {};
  attrs: Record<string, string> = {};
  children: (string | ElementStub)[] = [];
  style = { setProperty() {} };
  onPress?: () => void;
  append(...nodes: (string | ElementStub)[]) { this.children.push(...nodes); }
  replaceWith = vi.fn();
  replaceChildren(...nodes: (string | ElementStub)[]) { this.children = nodes; }
  setAttribute(name: string, value: string) { this.attrs[name] = value; }
  getAttribute(name: string) { return this.attrs[name]; }
  addEventListener() {}
  focus() {}
  querySelector() { return null; }
  closest() { return null; }
  get textContent(): string { return this.children.map(c => typeof c === 'string' ? c : c.textContent).join(' '); }
  set textContent(text: string) { this.children = [text]; }
}

const nodes: ElementStub[] = [];
beforeEach(() => {
  nodes.length = 0;
  vi.stubGlobal('document', { createElement() { const el = new ElementStub(); nodes.push(el); return el; } });
});
afterEach(() => { vi.unstubAllGlobals(); });
const byKey = (key: string) => [...nodes].reverse().find(el => el.dataset.key === key);
const press = (key: string) => byKey(key)!.onPress!();
const byClass = (name: string) => nodes.filter(el => el.className.split(' ').includes(name));

function menu(change: Partial<Save>) {
  const meta = createMeta({ getItem: () => null, setItem() {} });
  expect(meta.importText(toText({ ...newSave(), runs: 5, ...change }))).toBe(true);
  const ask = vi.fn<Ctx['ask']>(), sheet = vi.fn(), guard = vi.fn();
  const ctx = { meta, ask, sheet, guard, act: meta.act, sound() {}, refresh() {}, moment() {}, burst() {} } as unknown as Ctx;
  return { ctx, meta, ask, sheet, guard, confirm: () => ask.mock.calls.at(-1)![1]() };
}

it('puts two sentences above the first stage 50 report only', () => {
  vi.stubGlobal('Image', class {});
  vi.stubGlobal('window', { setTimeout() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.stubGlobal('cancelAnimationFrame', () => {});
  const { ctx, meta } = menu({ stagesWon: STAGES.slice(0, -1).map(s => s.id), colour: 'fire',
    bag: { 'rook-0:9': 1 }, worn: { ...newSave().worn, gun: 'rook-0:9' } });
  const report = createResults(ctx, vi.fn(), vi.fn());
  const result = {
    config: meta.runConfig({ stage: 50, seed: 17, endless: false }), won: true, wavesCleared: 15,
    ticks: 1, level: 1, kills: 1, hp: 1, maxHp: 85, cards: [], bosses: [], blocked: 0, coins: 0, fusions: [], elites: 0,
    bombs: { popped: 0, landed: 0 }, perfects: 0, powerDamage: 0, damageByWeapon: {}, damageByTurret: {},
  };
  report.show(result, meta.finish(result));
  expect(report.el.textContent).toContain('Ascension is open. Beat each world’s last stage for a Prime chest.');
  expect(report.el.textContent).toContain('Play stage 5');
  report.show(result, meta.finish(result));
  expect(report.el.textContent).not.toContain('Ascension is open.');
});

it('points home at the first missing finale and shows the next Endless goal', () => {
  vi.stubGlobal('Image', class {});
  vi.stubGlobal('window', { setTimeout() {} });
  const { ctx } = menu({ stagesWon: STAGES.map(s => s.id), ascension: 3, ascensionBest: 2, tourWins: [5, 25], bestEndless: 15 });
  const stages = createStages(ctx);
  expect(stages.stage).toBe(10);
  stages.map().draw();
  expect(byClass('pm-ascension')[0]!.textContent).toContain('Ascension 3: 2 of 10 worlds beaten');
  expect(byKey('asc-up')!.disabled).toBe(true);
  expect(byKey('endless')!.textContent).toContain('Next chest: wave 20');
  expect(byKey('stage-10')!.attrs['aria-current']).toBe('true');
  press('endless');
  expect(stages.line().textContent).toContain('Next chest: wave 20');
});

it('marks the last colour card in the unlock row and keeps the power and detail', () => {
  const fire = CARDS.find(c => c.family === 'fire')!;
  const line = (held: number, worth: number) => familyLine(fire, {
    cards: Array<string>(held).fill(fire.id), draft: { offers: [fire.id], level: 1, worth, visitor: null },
  })!;
  const last = FAMILIES.find(f => f.id === 'fire')!.steps.at(-1)!;
  expect(line(2, 1).textContent).not.toContain('full');
  for (const el of [line(5, 1), line(4, 3)]) {
    expect(el.className).toBe('pw-fam unlocks');
    expect(el.textContent).toMatch(/Fire\s+full/);
    expect(el.textContent).toContain('Unlocks ' + last.name);
    expect(el.textContent).toContain(last.text);
  }
});

it('updates the bag badge and the sheet when Rusty changes weapon', () => {
  const { ctx, meta } = menu({ bag: { 'hive-0:1': 1, 'hive-1:1': 1, 'juno-core:2': 1 }, worn: { ...newSave().worn, gun: 'hive-0:1' } });
  const items = createItems(ctx);
  items.draw();
  expect(byKey('item-juno-core:2')!.attrs['aria-label']).toContain('Fits Swarm');
  const head = () => itemSheet(ctx, 'core', 'juno-core:2').head!().line.textContent;
  expect(head()).toContain('Fits Swarm');
  meta.act({ kind: 'wear', slot: 'gun', item: 'hive-1:1' });
  items.draw();
  expect(byKey('item-juno-core:2')!.attrs['aria-label']).not.toContain('Fits');
  expect(head()).not.toContain('Fits');
});

it('lets Collect restart a patrol after the clock goes back without paying', () => {
  const future = Date.now() + 3600000;
  const { ctx, meta } = menu({ stagesWon: [1], achievements: ['stages-1'], patrolSince: future });
  createGoals(ctx).draw();
  expect(byKey('claim')!.disabled).toBe(false);
  press('claim');
  expect(meta.save.patrolSince).toBeLessThan(future);
  expect(meta.save.coins).toBe(0);
});

it('shows stages remaining for better odds and guards the new Open button', () => {
  const { ctx, meta, guard } = menu({ coins: 500, stagesWon: [1, 2, 3, 4] });
  createCrates(ctx).draw();
  expect(byClass('pm-chest-level')[0]!.textContent).toContain('Win 1 more stage for better odds');
  expect(byClass('pm-dim').some(el => el.textContent.includes('Earned chests grow'))).toBe(true);
  press('buy-salvage');
  expect(meta.save.crates.salvage).toBe(1);
  expect(guard).toHaveBeenCalled();
});

it('shows the next step for a sleeping weapon and the full unlock stage on tap', () => {
  const gun = 'hive-0:6';
  const { ctx } = menu({ stagesWon: [1, 2, 3], bag: { [gun]: 1 }, worn: { ...newSave().worn, gun } });
  itemSheet(ctx, 'gun', gun).draw();
  expect(byClass('pm-tier-lock')).toHaveLength(6);
  expect(byKey('tier-SS')!.attrs['aria-current']).toBe('step');
  expect(byKey('tier-SS')!.attrs['aria-label']).toContain('sleeping');
  expect(byClass('pm-tier-note')[0]!.textContent).toBe('Sleeping: works like tier B until you win stage 6.');
  const facts = byClass('pm-tier-facts')[0]!;
  expect(byKey('tier-B')!.textContent).toContain('Up to 4 missiles');
  expect(facts.textContent).toContain('Gold tracers unlock after stage 11.');
  press('tier-A');
  expect(facts.textContent).toContain('Opens after stage 6');
  press('tier-SS');
  expect(facts.textContent).toContain('Preview · SS Twin fins');
  expect(facts.textContent).toContain('Opens after stage 17');
  press('tier-SS');
  expect(facts.textContent).not.toContain('Opens');
});

it('says that a special weapon works like the first of its two until tier A opens', () => {
  const gun = 'rook-2:4';
  const { ctx } = menu({ stagesWon: [1, 2, 3], bag: { [gun]: 1 }, worn: { ...newSave().worn, gun } });
  itemSheet(ctx, 'gun', gun).draw();
  expect(byClass('pm-tier-note')[0]!.textContent).toBe('Sleeping: works like a tier B Tin Rocket until you win stage 6.');
  expect(byKey('tier-B')!.textContent).toMatch(/^B \d (small |big )?rockets?/);
});

it('explains a sleeping weapon on equip instead of promising the locked bonus', () => {
  const gun = 'hive-0:6';
  const { ctx, meta } = menu({ bag: { 'rook-0:1': 1, [gun]: 1 }, worn: { ...newSave().worn, gun: 'rook-0:1' } });
  const moment = vi.spyOn(ctx, 'moment');
  itemSheet(ctx, 'gun', gun).draw();
  press('wear');
  expect(meta.save.worn.gun).toBe(gun);
  expect(moment.mock.calls[0]![0].text).toBe('Sleeping: works like tier D until you win stage 1.');
});

it('marks sleeping copies on Rusty, in the bag and on the rack, with one dismissible tip', () => {
  const gun = 'hive-0:6', core = 'rook-core:2';
  const { ctx, meta } = menu({ bag: { [gun]: 2, [core]: 1 }, worn: { ...newSave().worn, gun, core } });
  const items = createItems(ctx);
  items.draw();
  weaponSheet(ctx).draw();
  expect(byClass('pm-sleep-mark')).toHaveLength(4);
  expect(byKey('held-copy')!.textContent).toContain('In use');
  for (const key of ['slot-gun', 'slot-core', 'item-' + gun, 'gun-hive-0']) expect(byKey(key)!.attrs['aria-label']).toContain('sleeping');
  expect(byClass('pm-sleep-note')).toHaveLength(1);
  expect(byClass('pm-sleep-note')[0]!.textContent).toContain('SS barrel · D attacks. Beat stage 1 for C attacks.');
  expect(meta.runConfig({ seed: 1, stage: 1, endless: false })).toMatchObject({ barrelTier: 6, gunTier: 1 });
  press('dismiss-sleep');
  nodes.length = 0;
  items.draw();
  expect(byClass('pm-sleep-note')).toHaveLength(0);
  expect(meta.save.worn.gun).toBe(gun);
  expect(meta.importText(toText({ ...meta.save, stagesWon: STAGES.slice(0, 17).map(s => s.id) }))).toBe(true);
  items.draw();
  expect(byKey('item-' + gun)!.attrs['aria-label']).not.toContain('sleeping');
});

it('opens the held family, keeps other finds new and honours a direct preview', () => {
  const { ctx, meta } = menu({ bag: { 'hive-0:1': 1, 'isla-1:2': 1 }, worn: { ...newSave().worn, gun: 'hive-0:1' } });
  const rack = weaponSheet(ctx);
  rack.draw();
  expect(byClass('pm-gun-tile')).toHaveLength(3);
  expect(byKey('family-hive')!.attrs['aria-pressed']).toBe('true');
  expect(byKey('gun-isla-1')).toBeUndefined();
  expect(meta.save.seen).not.toContain('gun-isla-1');
  nodes.length = 0;
  weaponSheet(ctx, 'isla-1').draw();
  expect(byKey('family-isla')!.attrs['aria-pressed']).toBe('true');
  expect(byKey('gun-isla-1')!.className).toContain('highlight');
  expect(byKey('gun-isla-1')!.textContent).toContain(itemName('isla-1:2'));
  expect(meta.save.seen).toContain('gun-isla-1');
});

it('keeps the family through redraws and restores all guns after a locked preview', () => {
  const { ctx, sheet, meta } = menu({});
  const rack = weaponSheet(ctx);
  rack.draw();
  expect(byKey('first-gun')).toBeDefined();
  expect(byKey('level-gun')).toBeDefined();
  press('family-cosmo');
  nodes.length = 0;
  rack.draw();
  expect(byKey('gun-cosmo-2')).toBeDefined();
  expect(byClass('pm-special-recipe')).toHaveLength(1);
  press('family-all');
  nodes.length = 0;
  rack.draw();
  expect(byClass('pm-special-recipe')).toHaveLength(7);
  expect(byClass('pm-gun-tile')).toHaveLength(21);
  const attacks = byClass('pm-attack').map(el => el.textContent);
  expect(new Set(attacks).size).toBe(21);
  expect(attacks.every((text, i) => text && meta.info.guns[i]!.text.startsWith(text))).toBe(true);
  press('gun-nix-1');
  sheet.mock.calls.at(-1)![0].draw();
  press('back-rack');
  expect(sheet).toHaveBeenLastCalledWith(rack);
  nodes.length = 0;
  rack.draw();
  expect(byKey('family-all')!.attrs['aria-pressed']).toBe('true');
  expect(byKey('gun-nix-1')!.className).toContain('highlight');
});

it('keeps all three sockets full while the merge is locked, without a badge', () => {
  const gun = 'hive-0:3';
  const { ctx } = menu({ stagesWon: [1, 2, 3], bag: { [gun]: 3 }, worn: { ...newSave().worn, gun } });
  createItems(ctx).draw();
  itemSheet(ctx, 'gun', gun).draw();
  expect(byClass('pm-recipe')[0]!.textContent).toContain('3 of 3');
  expect(byClass('pm-can-merge')).toHaveLength(0);
  expect(byKey('item-' + gun)!.attrs['aria-label']).not.toContain('merge');
  expect(byKey('merge')).toMatchObject({ disabled: true, textContent: 'Opens after stage 6' });
  expect(byKey('merge-all')!.disabled).toBe(true);
  expect(byKey('upgrade')).toBeUndefined();
});

it('says when two equal weapons of a closed tier can become a special one', () => {
  const { ctx } = menu({ stagesWon: [1, 2, 3, 4, 5, 6], bag: { 'hive-0:5': 1, 'hive-1:5': 1 }, worn: { ...newSave().worn, gun: 'hive-0:5' } });
  weaponSheet(ctx).draw();
  const text = byClass('pm-special-recipe').map(el => el.textContent).find(t => t.includes('Opens after stage 11'));
  expect(text).toBeDefined();
  expect(text).not.toContain('Match their tiers');
});

it('distinguishes temporary limits from fully upgraded places and wall guns', () => {
  const turret = 'missile-rack';
  const draw = (core: number, wall: number) => {
    const { ctx } = menu({ stagesWon: [1], levels: { ...newSave().levels, core }, turrets: { [turret]: wall }, pads: [turret, null, null, null] });
    itemSheet(ctx, 'core', null).draw();
    wallSheet(ctx, 0).draw();
  };
  draw(11, 5);
  for (const key of ['level-core', 'upgrade']) expect(byKey(key)).toMatchObject({ disabled: true, textContent: 'Win stage 2 to go on' });
  nodes.length = 0;
  draw(60, 20);
  expect(byKey('level-core')).toBeUndefined();
  expect(byKey('upgrade')).toBeUndefined();
  expect(byClass('pm-state')[0]!.textContent).toContain('Fully upgraded');
});

it('previews another tier without changing the current tier or the merge inputs', () => {
  const gun = 'hive-0:2';
  const { ctx, meta } = menu({ stagesWon: STAGES.map(s => s.id), bag: { [gun]: 1, 'rook-0:2': 1 }, worn: { ...newSave().worn, gun } });
  itemSheet(ctx, 'gun', gun).draw();
  expect(byClass('pm-tier').map(el => el.textContent.trim().split(' ')[0])).toEqual(['D', 'C', 'B', 'A', 'S', 'SS', 'SSS', 'Legendary', 'Mythic']);
  const facts = byClass('pm-tier-facts')[0]!;
  expect(byKey('tier-C')!.textContent).toBe('C Up to 3 missiles');
  expect(facts.textContent).toMatch(/^Power Shot /);
  expect(facts.textContent).not.toContain('Second Wind');
  press('tier-B');
  expect(facts.textContent).toContain('Second Wind');
  press('tier-SSS');
  expect(facts.textContent).toContain('Second Wind');
  expect(byKey('tier-SSS')!.textContent).toContain('SSS Up to 12 missiles');
  expect(byKey('tier-C')?.attrs['aria-current']).toBe('step');
  press('tier-C');
  expect(facts.textContent).toMatch(/^Power Shot /);
  expect(facts.textContent).not.toContain('Second Wind');
  expect(byClass('pm-socket')).toHaveLength(1);
  expect(byClass('pm-recipe')[0]!.textContent).toContain('2 of 3');
  expect(byKey('merge')).toBeUndefined();
  expect(byKey('sell-one')).toBeUndefined();
  expect(meta.save.worn.gun).toBe(gun);
});

it('offers a hand merge and opens its recipe without spending a piece', () => {
  const item = 'rook-core:7';
  const { ctx, meta, sheet } = menu({ stagesWon: STAGES.slice(0, 35).map(s => s.id),
    bag: { [item]: 3, 'rook-0:1': 1 }, worn: { ...newSave().worn, gun: 'rook-0:1', core: item } });
  createItems(ctx).draw();
  expect(byKey('upgrade')!.textContent).toContain(itemName(item));
  press('upgrade');
  sheet.mock.calls[0]![0].draw();
  expect(byKey('merge')!.textContent).toBe('Merge');
  expect(meta.save.bag[item]).toBe(3);
});

it('only shows a still sleeping quirk when previewing the next tier', () => {
  const { ctx } = menu({ bag: { 'nix-glove:1': 1 } });
  itemSheet(ctx, 'glove', 'nix-glove:1').draw();
  const facts = byClass('pm-tier-facts')[0]!;
  expect(facts.textContent).not.toContain('Hat Trick');
  press('tier-C');
  expect(facts.textContent).toContain('wakes at tier A');
  press('tier-B');
  expect(facts.textContent).not.toContain('Hat Trick');
  press('tier-A');
  expect(facts.textContent).toContain('Hat Trick');
  expect(facts.textContent).not.toContain('wakes at');
});

it.each(['rook-0:9', 'juno-0:9', 'hive-0:1'] as const)('counts one plain Mythic as 1 of 2 with %s worn', gun => {
  const item = 'rook-0:9';
  const { ctx } = menu({ stagesWon: STAGES.map(s => s.id), bag: { [item]: 1, 'juno-0:9': 1, 'hive-0:1': 1 },
    mythicStars: { [item]: [1] }, worn: { ...newSave().worn, gun } });
  createItems(ctx).draw();
  expect(byClass('pm-can-merge')).toHaveLength(0);
  itemSheet(ctx, 'gun', item).draw();
  expect(byClass('pm-recipe')[0]!.textContent).toContain('1 of 2');
  expect(byClass('pm-socket').map(el => el.textContent)).toEqual(['Mythic']);
  expect(byKey('merge')).toBeUndefined();
});

it('takes one piece or all of them off, keeps the weapon, and always shows Merge all', () => {
  const { ctx, meta, sheet } = menu({ stagesWon: STAGES.slice(0, 12).map(s => s.id),
    bag: { 'rook-0:1': 1, 'rook-core:2': 1, 'rook-helmet:2': 1 }, worn: { ...newSave().worn, gun: 'rook-0:1', core: 'rook-core:2', helmet: 'rook-helmet:2' } });
  createItems(ctx).draw();
  expect(byKey('merge-all')!.disabled).toBe(true);
  itemSheet(ctx, 'core', 'rook-core:2').draw();
  press('take-off');
  expect(sheet).toHaveBeenLastCalledWith(null);
  expect(meta.save.worn).toMatchObject({ gun: 'rook-0:1', core: null, helmet: 'rook-helmet:2' });
  expect(meta.save.bag['rook-core:2']).toBe(1);
  press('take-off-all');
  expect(meta.save.worn).toMatchObject({ gun: 'rook-0:1', core: null, helmet: null });
  nodes.length = 0;
  createItems(ctx).draw();
  expect(byKey('take-off-all')!.disabled).toBe(true);
  expect(byKey('wear-best')).toBeTruthy();
  nodes.length = 0;
  itemSheet(ctx, 'gun', 'rook-0:1').draw();
  expect(byKey('take-off')).toBeUndefined();
});

it('shows stars on Rusty, loose copies, the ladder and the hand merge, stopping at five', () => {
  const gun = 'rook-0:9';
  const { ctx, meta, ask, confirm } = menu({ stagesWon: STAGES.map(s => s.id), bag: { [gun]: 4 },
    mythicStars: { [gun]: [2] }, worn: { ...newSave().worn, gun } });
  createItems(ctx).draw();
  expect(byKey('slot-gun')!.textContent).toContain('M★1');
  expect(byKey('item-' + gun)!.textContent).not.toContain('★');
  expect(byKey('item-' + gun + '★1')!.textContent).toContain('M★1');
  const sheet = itemSheet(ctx, 'gun', gun);
  expect(sheet.head!().line.textContent).toContain('Rocket set · +1500% damage');
  sheet.draw();
  expect(byClass('pm-tier').at(-1)!.textContent).toContain('Mythic★1');
  expect(byClass('pm-recipe')[0]!.textContent).toContain('M★2');
  expect(byClass('pm-recipe')[0]!.textContent).toContain('2 of 2');
  expect(byClass('pm-letter').slice(-4).map(el => el.textContent)).toEqual(['M★1', 'M', 'M', 'M★2']);
  press('merge');
  expect(ask.mock.calls[0]![0].title).toContain('Mythic★2');
  confirm();
  expect(meta.save.mythicStars?.[gun]).toEqual([1, 1]);
  nodes.length = 0;
  const capped = menu({ stagesWon: STAGES.map(s => s.id), bag: { [gun]: 1 }, mythicStars: { [gun]: [0, 0, 0, 0, 1] } });
  itemSheet(capped.ctx, 'gun', gun).draw();
  expect(byClass('pm-recipe')).toHaveLength(0);
});

it('shows star sockets on plain Mythic and confirms a last weapon sale', () => {
  const { ctx, meta, ask, confirm, sheet } = menu({ stagesWon: STAGES.map(s => s.id), bag: { 'rook-0:9': 1, 'hive-0:1': 1 }, worn: { ...newSave().worn, gun: 'hive-0:1' } });
  const old = itemSheet(ctx, 'gun', 'rook-0:9');
  old.draw();
  press('perks');
  old.draw();
  expect(byClass('pm-tier-power')[0]!.textContent).toContain('Old Faithful');
  expect(byClass('pm-recipe')[0]!.textContent).toContain('M★1');
  expect(byClass('pm-socket').slice(-2).map(el => el.textContent)).toEqual(['Mythic', 'Mythic']);
  expect(byKey('sell-all')).toBeUndefined();
  press('sell-one');
  expect(ask.mock.calls[0]![0].text).toBe('This is a Mythic item. This is your last Old Faithful.');
  expect(meta.save.bag['rook-0:9']).toBe(1);
  confirm();
  expect(meta.save.bag['rook-0:9']).toBeUndefined();
  expect(sheet).toHaveBeenCalledWith(null);
});

it('shows three things about an item first: better or worse, what it does, how it grows', () => {
  const { ctx } = menu({ stagesWon: STAGES.map(s => s.id), bag: { 'rook-0:5': 1, 'isla-1:4': 1 }, worn: { ...newSave().worn, gun: 'rook-0:5' } });
  const sheet = itemSheet(ctx, 'gun', 'isla-1:4'), shown = () => (sheet.draw() as unknown as (ElementStub | null)[]).filter(el => el).map(el => el!.className);
  expect(shown()).toEqual(['pm-verdict down', 'pm-does', 'pm-combine', 'pm-two pm-item-actions', expect.stringContaining('pm-perk-toggle')]);
  expect(byClass('pm-verdict')[0]!.textContent).toMatch(/^[\d,]+ weaker.*than your Boom Rocket/);
  expect(byClass('pm-craft-result')[0]!.textContent).toBe('S: Up to 5 ice streams Find any 2 more tier A weapons');
  press('perks');
  expect(shown().length).toBeGreaterThan(6);
});

it('says before a merge what it gives and what it costs, and which stage it waits for', () => {
  const gun = 'rook-0:1', { ctx } = menu({ stagesWon: STAGES.map(s => s.id), bag: { [gun]: 3 }, worn: { ...newSave().worn, gun } });
  itemSheet(ctx, 'gun', gun).draw();
  expect(byClass('pm-craft-result')[0]!.textContent).toMatch(/^C: .+ Equips now · Power \+\d/);
  nodes.length = 0;
  const early = menu({ stagesWon: [1], bag: { 'rook-glove:3': 2 } });
  itemSheet(early.ctx, 'glove', 'rook-glove:3').draw();
  expect(byClass('pm-craft-result')[0]!.textContent).toMatch(/^A: .+ Find any 1 more tier B glove · Opens after stage \d+$/);
});

it('forgets a previewed tier when the details close', () => {
  const gun = 'rook-0:1', { ctx } = menu({ stagesWon: [1], bag: { [gun]: 1 }, worn: { ...newSave().worn, gun } });
  const sheet = itemSheet(ctx, 'gun', gun);
  sheet.head!();
  sheet.draw();
  press('perks');
  sheet.draw();
  press('tier-Mythic');
  expect(byKey('tier-Mythic')!.getAttribute('aria-pressed')).toBe('true');
  press('perks');
  expect(byKey('tier-Mythic')!.getAttribute('aria-pressed')).toBe('false');
});

it('sells one safely, then asks before losing a ready merge and keeps the worn copy', () => {
  const core = 'rook-core:2';
  const { ctx, meta, ask, confirm } = menu({ stagesWon: [1, 2, 3], bag: { [core]: 4 }, worn: { ...newSave().worn, core } });
  const sheet = itemSheet(ctx, 'core', core);
  sheet.draw();
  expect(byKey('sell-one')).toBeUndefined();
  press('perks');
  sheet.draw();
  expect(byKey('sell-one')!.textContent).toBe('Sell 1 · +15 coins');
  press('sell-one');
  expect(ask).not.toHaveBeenCalled();
  expect(meta.save.bag[core]).toBe(3);
  sheet.draw();
  press('sell-all');
  expect(ask.mock.calls[0]![0].text).toContain('ready merge');
  expect(meta.save.bag[core]).toBe(3);
  confirm();
  expect(meta.save.bag[core]).toBe(1);
  expect(meta.save.worn.core).toBe(core);
});

it('always confirms bulk merges after explaining permanence', () => {
  const core = 'rook-core:1';
  const { ctx, meta, ask, confirm } = menu({ stagesWon: [1], bag: { [core]: 6 } });
  itemSheet(ctx, 'core', core).draw();
  press('merge');
  expect(ask.mock.calls[0]![0].text).toContain('permanent');
  expect(meta.save.bag[core]).toBe(6);
  confirm();
  merge(ctx);
  expect(ask).toHaveBeenCalledTimes(2);
  expect(ask.mock.calls[1]![0].text).toContain('two extra pieces');
  expect(meta.save.bag[core]).toBe(3);
  confirm();
  expect(meta.save.bag['rook-core:2']).toBe(2);
  const fresh = menu({ stagesWon: [1], bag: { [core]: 3 } });
  merge(fresh.ctx);
  expect(fresh.ask.mock.calls[0]![0].text).toContain('permanent');
});

it('offers refunds only for paid levels and asks before resetting either kind', () => {
  const turret = 'missile-rack';
  const { ctx, meta, ask, confirm } = menu({ levels: { ...newSave().levels, core: 11 }, turrets: { [turret]: 6 }, pads: [turret, null, null, null] });
  itemSheet(ctx, 'pack', null).draw();
  expect(byKey('refund-pack')).toBeUndefined();
  itemSheet(ctx, 'core', null).draw();
  const refund = meta.info.slots.core.refund;
  press('refund-core');
  expect(ask.mock.calls[0]![0].text).toBe(`Get all ${refund.toLocaleString('en-US')} coins back to spend elsewhere. You keep your items, tiers and stars.`);
  expect(meta.save.levels.core).toBe(11);
  confirm();
  expect(meta.save.levels.core).toBe(1);
  wallSheet(ctx, 0).draw();
  press('refund-missile-rack');
  expect(meta.save.turrets[turret]).toBe(6);
  confirm();
  expect(meta.save.turrets[turret]).toBe(1);
  expect(meta.save.pads[0]).toBe(turret);
});

it('saves both aim choices and reflects the choice after a redraw', () => {
  const { ctx, meta } = menu({});
  const settings = createSettings(ctx, () => {});
  settings.draw();
  press('set-Aim-false');
  expect(meta.save.settings.autoAim).toBe(false);
  settings.draw();
  expect(byKey('set-Aim-false')?.attrs['aria-pressed']).toBe('true');
  press('set-Aim-true');
  expect(meta.save.settings.autoAim).toBe(true);
});

it('names the weapon he holds, not a better copy of it', () => {
  const { ctx } = menu({ stagesWon: STAGES.map(s => s.id), bag: { 'rook-0:1': 1, 'rook-0:8': 1 }, guns: ['rook-0'], worn: { ...newSave().worn, gun: 'rook-0:1' } });
  weaponSheet(ctx).draw();
  expect(byKey('held-copy')!.textContent).toBe(`In use · ${itemName('rook-0:1')} · Tier D`);
  expect(byKey('held-copy')!.textContent).not.toContain('Old Faithful');
});

it('marks the missing parts of a Legendary recipe with a letter, and says the whole word aloud', () => {
  const { ctx } = menu({ stagesWon: STAGES.map(s => s.id), bag: { 'rook-core:8': 1, 'hive-0:1': 1 }, worn: { ...newSave().worn, gun: 'hive-0:1' } });
  itemSheet(ctx, 'core', 'rook-core:8').draw();
  expect(byClass('pm-socket').map(el => el.textContent)).toEqual(['L', 'L']);
  expect(byClass('pm-recipe')[0]!.attrs['aria-label']).toContain('Tier Legendary');
});

it('shows all seven skill branches and lets players inspect Legendary without spending', () => {
  const cards = ['burn-rounds', 'burn-rounds', 'burn-rounds', 'burn-rounds', 'ice-rounds'] as const;
  skillTree({ cards: [...cards] });
  const nodes = byClass('pw-node'), info = byClass('pw-tree-info')[0]!;
  expect(nodes).toHaveLength(14);
  expect(byClass('lit')).toHaveLength(1);
  expect(info.textContent).toContain('Legendary · Inferno 2 more Fire');
  nodes[3]!.onPress!();
  expect(info.textContent).toContain('Legendary · Deep winter 5 more Ice');
  expect(nodes.filter(n => n.attrs['aria-pressed'] === 'true')).toEqual([nodes[3]]);
  expect(cards).toHaveLength(5);
});

it('previews the Mythic armour target and tracks usable ingredients without consuming them', () => {
  const key = 'isla-armour:7';
  const { ctx, meta } = menu({ stagesWon: STAGES.slice(0, 37).map(s => s.id), bag: { [key]: 1, 'bram-armour:8': 3 },
    worn: { ...newSave().worn, armour: key } });
  const before = toText(meta.save);
  itemSheet(ctx, 'armour', key).draw();
  press('mythic-goal');
  const text = byClass('pm-mythic-detail')[0]!.textContent;
  expect(text).toContain('2/3 Legendary armour pieces');
  expect(text).toContain('Beat stage 46');
  expect(text).toContain('Starburst');
  expect(toText(meta.save)).toBe(before);
});

it('names the free starting cards and switches families without charging', () => {
  for (const count of [10, 20]) {
    const { ctx, meta, sheet } = menu({ stagesWon: STAGES.slice(0, count).map(s => s.id) });
    const coins = meta.save.coins;
    expect(createStages(ctx).starters().draw()).toHaveLength(8);
    expect(byKey('starter-ice')!.textContent).toContain('Ice rounds');
    press('starter-ice');
    expect(sheet).toHaveBeenCalledWith(null);
    expect(meta.save.coins).toBeGreaterThanOrEqual(coins);
    expect(meta.runConfig({ stage: 11, seed: 1, endless: false }).start)
      .toEqual(count === 10 ? ['ice-rounds'] : ['ice-rounds', 'power-freeze']);
  }
});

it('compares the worn item with its replacement, names its finish and cancels the timer on tap', () => {
  vi.useFakeTimers();
  try {
    const old = 'hive-0:6', item = 'hive-0:7';
    const { ctx } = menu({ bag: { [old]: 1, [item]: 1 }, worn: { ...newSave().worn, gun: old } });
    const closed = vi.fn(), panel = createMoment(vi.fn(), closed);
    vi.spyOn(ctx, 'moment').mockImplementation(panel.show);
    itemSheet(ctx, 'gun', old).draw();
    itemSheet(ctx, 'gun', item).draw();
    press('wear');
    expect(panel.el.textContent).toContain('Gold trail and finishing hit');
    const pair = byClass('pm-lift')[0]!;
    expect((pair.children[0] as ElementStub).dataset.tier).toBe('6');
    expect((pair.children[2] as ElementStub).dataset.tier).toBe('7');
    expect(byClass('pm-shot-sample')).toHaveLength(1);
    panel.next();
    expect(panel.el.hidden).toBe(true);
    vi.advanceTimersByTime(3000);
    expect(closed).toHaveBeenCalledTimes(1);
  } finally { vi.useRealTimers(); }
});

it('auto-dismisses a low tier merge in under a second', () => {
  vi.useFakeTimers();
  try {
    const old = 'rook-0:1', { ctx, confirm } = menu({ stagesWon: [1], bag: { [old]: 3 }, worn: { ...newSave().worn, gun: old } });
    const panel = createMoment(vi.fn(), vi.fn());
    vi.spyOn(ctx, 'moment').mockImplementation(panel.show);
    merge(ctx, old);
    confirm();
    expect(panel.el.textContent).toContain('Brighter spark');
    expect(panel.el.hidden).toBe(false);
    vi.advanceTimersByTime(999);
    expect(panel.el.hidden).toBe(true);
  } finally { vi.useRealTimers(); }
});

it('compares a better chest find against the previous slot and skips to usable loot', () => {
  vi.useFakeTimers();
  try {
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const { ctx, meta } = menu({ bag: { 'rook-0:6': 1 }, worn: { ...newSave().worn, gun: 'rook-0:6' } });
    vi.spyOn(meta, 'openCrate').mockReturnValue(['rook-0:7']);
    const opening = createOpening(ctx, vi.fn());
    opening.show(['prime']);
    opening.next();
    expect(byClass('pm-lift-caption')[0]?.textContent).toBe('Gold trail and finishing hit');
    expect((byClass('pm-lift')[0]!.children[0] as ElementStub).dataset.tier).toBe('6');
    opening.next();
    expect(byClass('pm-foot-row').at(-1)!.inert).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  } finally { vi.useRealTimers(); }
});

it('switches the large picture to the inspected finish without changing equipment', () => {
  const gun = 'nix-0:3', { ctx, meta } = menu({ bag: { [gun]: 1 }, worn: { ...newSave().worn, gun } });
  const sheet = itemSheet(ctx, 'gun', gun);
  const current = sheet.head!().art as unknown as ElementStub;
  sheet.draw();
  press('tier-Legendary');
  const next = current.replaceWith.mock.calls[0]![0] as ElementStub;
  expect((next.children[0] as ElementStub).dataset.edge).toBe('ember');
  expect(meta.save.worn.gun).toBe(gun);
});
