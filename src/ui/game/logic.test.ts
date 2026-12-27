import { describe, expect, it } from 'vitest';
import type { BossState, CommandBody, Gesture, WeaponId } from '../../contracts';
import { CARDS, DRAFT, PAIRS, PLANS, restingBoss, restingTrait, TUNING, WEAPONS } from '../../data';
import { cardIcon, effectIcon, weaponIcon } from './icons';
import { hasPicture } from './pictures';
import { targetOf } from './preview';
import { BattleTouches, fieldPoint, targetAt, PressGuard, pairHint, planMark, waveMarks, copiesOf, familyProgress, furyText, nextWorth, roadLength, spareDamage, barSteps, cityIsLow, cardView, damageRows, fusionProgress, resultText, shortNumber, shownHp, skillView, takenCards } from './logic';
import { gambleResult } from './gamble';
import { createTips } from './tips';

const ALL: WeaponId[] = ['seeker-missiles', 'lance-laser', 'siege-rocket', 'cryo-beam'];
const build = (ranks: Partial<Record<WeaponId, number>>, more: { cards?: string[]; fusions?: ('yellow' | 'cyan' | 'magenta')[]; loadout?: WeaponId[] } = {}) => ({
  weapons: (Object.entries(ranks) as [WeaponId, number][]).map(([weapon, rank]) => ({ weapon, rank, cooldown: 0, targets: [], ramp: 0, end: null })),
  cards: more.cards ?? [], fusions: more.fusions ?? [], config: { loadout: more.loadout ?? ALL },
});

describe('one stop per wave', () => {
  it('marks only the stops of this run and the final boss', () => {
    const stops = { 1: 'planner', 2: 'smith', 4: 'wreck', 9: 'copier', 13: 'crossroads' } as const;
    const marks = waveMarks(stops, 1);
    expect(marks).toHaveLength(TUNING.waves);
    expect(marks.filter(Boolean)).toEqual(['planner', 'smith', 'wreck', 'copier', 'crossroads', 'boss']);
    expect(marks[8]).toBe('copier');
    expect(marks[4]).toBeUndefined();
    expect(waveMarks({}, 1).filter(Boolean)).toEqual(['boss']);
    expect(waveMarks(TUNING.visitors, 8).filter(Boolean)).toEqual([...Object.values(TUNING.visitors), 'boss']);
    expect(waveMarks(stops, TUNING.waves + 1)).toEqual([undefined, ...marks.slice(1)]);
  });
  it('uses the gamble event or the immediate follow-up draft, without replaying an old result', () => {
    const cards = ['power', 'wreck-button'], draft = { visitor: null, level: 1, worth: 3, offers: ['power'] };
    expect(gambleResult({ cards, draft }, 1)).toBe(true);
    expect(gambleResult({ cards, draft: null }, 1)).toBe(false);
    expect(gambleResult({ cards, draft }, -1)).toBeUndefined();
    expect(gambleResult({ cards, draft }, 2)).toBeUndefined();
    expect(gambleResult({ cards: ['wreck-grab'], draft }, 0)).toBeUndefined();
    expect(gambleResult({ cards, draft: null }, 2, [{ kind: 'gamble', tick: 1, won: true }])).toBe(true);
  });
  it('uses the stretch after this wave, including in Endless', () => {
    expect([3, 7, 11, 18, 26].map(roadLength)).toEqual([4, 4, 3, 4, 3]);
    expect([0, 1, 2, 3, 6].map(nextWorth)).toEqual([1, 1, 2, 3, 3]);
  });
  it('counts the whole pick for the family even if copies overflow', () => {
    const copies = (id: string) => copiesOf(CARDS.find((c) => c.id === id)!, build({ popgun: 3 }, { cards: ['power'] }), 3);
    expect(copies('build-arc-coil')).toBe(1);
    expect(copies('power')).toBe(1);
    expect(spareDamage(3 - copies('rank-popgun'))).toBe('+40% damage');
    expect(spareDamage(1)).toBe('+20% damage');
    expect(familyProgress(1, 3)).toEqual({ after: 4, added: 3 });
    expect(familyProgress(5, 3)).toEqual({ after: 6, added: 1 });
  });
  it('names extra damage by family and leaves the original spare parts alone', () => {
    expect(takenCards(['spare-ice', 'spare-plain', 'spare-ice', 'spare-heart', 'spare-disc']).map((c) => [c.name, c.count]))
      .toEqual([['Ice · +20% damage', 2], ['+20% damage', 1], ['Spare heart', 1], ['Spare disc', 1]]);
  });
});

describe('press guard for panels', () => {
  const opened = () => { const g = new PressGuard<string>({ delay: 400, alone: true }); g.open(1000); return g; };

  it('ignores a press that starts in the first 400 ms, even if it ends later', () => {
    const g = opened();
    expect(g.down(1, 'a', 1399, true)).toBe(false);
    expect(g.up(1, 'a')).toBeNull();
    expect(g.down(1, 'a', 1400, true)).toBe(true);
    expect(g.up(1, 'a')).toBe('a');
  });
  it('needs the press to end on the card it started on', () => {
    const g = opened();
    g.down(1, 'a', 2000, true);
    expect(g.up(1, 'b')).toBeNull();
    g.down(1, 'a', 2100, true);
    expect(g.up(1, null)).toBeNull();
    g.down(1, null, 2200, true);
    expect(g.up(1, 'a')).toBeNull();
  });
  it('never counts a finger that was down when the cards appeared', () => {
    const g = new PressGuard<string>({ delay: 400, alone: true });
    g.down(1, null, 500, true);
    g.open(1000);
    expect(g.anyHeld).toBe(true);
    // A second finger does not count until the first is gone.
    g.down(2, 'a', 2000, false);
    expect(g.up(2, 'a')).toBeNull();
    expect(g.up(1, 'a')).toBeNull();
    g.down(3, 'a', 2100, true);
    expect(g.up(3, 'a')).toBe('a');
  });
  it('drops a press when another finger lands, or the browser cancels it', () => {
    const g = opened();
    g.down(1, 'a', 2000, true);
    g.down(2, 'b', 2010, false);
    expect(g.up(1, 'a')).toBeNull();
    expect(g.up(2, 'b')).toBeNull();
    g.down(3, 'a', 2100, true);
    g.cancel(3);
    expect(g.up(3, 'a')).toBeNull();
  });
  it('starts again when new cards appear in the middle of a press', () => {
    const g = opened();
    g.down(1, 'a', 2000, true);
    g.open(2050);
    expect(g.up(1, 'a')).toBeNull();
  });
  it('recovers when a lift was never reported', () => {
    const g = opened();
    g.down(1, null, 2000, true);
    g.down(9, 'a', 3000, true);
    expect(g.up(9, 'a')).toBe('a');
  });
  it('lets battle buttons work at once while a thumb is aiming', () => {
    const g = new PressGuard<string>({ delay: 0, alone: false });
    g.down(1, null, 0, true);
    g.down(2, 'speed', 5, false);
    expect(g.up(2, 'speed')).toBe('speed');
  });
});

describe('card text', () => {
  it('marks only matching family cards, including ranks, never trades or uncoloured offers', () => {
    for (const plan of PLANS) {
      const marked = CARDS.filter((c) => planMark(plan.id, c) === 'Your build');
      expect(marked).toEqual(plan.family ? CARDS.filter((c) => c.family === plan.family) : []);
      const view = cardView(`plan-${plan.id}`, build({}));
      expect(view.text).toBe(plan.text);
      expect(view.price).toBe(plan.price ?? undefined);
    }
    expect(planMark(null, CARDS.find((c) => c.id === 'rank-popgun')!)).toBe('');
    expect(planMark('force', CARDS.find((c) => c.id === 'rank-popgun')!)).toBe('Your build');
  });
  it('honours the copier even at the copy limit and still caps weapon ranks', () => {
    const held = { ...build({ popgun: 3 }, { cards: ['power', 'power'] }), draft: { visitor: 'copier' as const, level: 1, worth: 2, offers: [] } };
    expect(copiesOf(CARDS.find((c) => c.id === 'power')!, held, 2)).toBe(2);
    expect(cardView('rank-popgun', held, 2).name).toBe('Rank 3 to 4');
    expect(cardView('wreck-carry', held)).toMatchObject({ price: 'The city takes 25% damage', text: 'A card that counts three times' });
  });
  it('shows the weapon, both ranks and the text of the rank it reaches', () => {
    expect(cardView('rank-seeker-missiles', build({ 'seeker-missiles': 2 }))).toMatchObject({ name: 'Rank 2 to 3', text: '1 more missile, and all hit harder', colours: ['green'] });
    expect(cardView('build-cryo-beam', build({}))).toMatchObject({ name: 'Cryo Beam', colours: ['blue'] });
  });
  it('counts copies and gives cards the colour they help', () => {
    expect(cardView('power', build({}, { cards: ['power', 'repair', 'power'] })).note).toBe('Have 2 of 2');
    expect(cardView('power', build({})).note).toBe('');
    expect(cardView('sidewind', build({})).colours).toEqual(['red']);
    expect(cardView('blackout', build({})).colours).toEqual([]);
    expect(cardView('fusion-cyan', build({}))).toMatchObject({ note: 'Green + blue', colours: ['green', 'blue'] });
  });
  it('separates the health price from the benefit only on costly deals', () => {
    const rusty = build({ popgun: 1 }, { loadout: ['popgun'] });
    expect(cardView('shady-core', rusty)).toMatchObject({ price: 'Lose 20% of full health', text: 'A Rare card that counts double' });
    expect(cardView('loose-change', rusty).price).toBeUndefined();
    expect(cardView('patch-up', rusty).price).toBeUndefined();
    expect(cardView('rank-popgun', rusty)).toMatchObject({ name: 'Rank 1 to 2', hint: null });
  });
  it('survives a card it does not know', () => {
    expect(cardView('strange-new-card', build({}))).toMatchObject({ name: 'Strange new card', def: null });
  });
  it('has a name, words and a real icon for every card', () => {
    const unknown = effectIcon(null);
    for (const c of CARDS) {
      const view = cardView(c.id, build({ 'seeker-missiles': 1, 'lance-laser': 1, 'siege-rocket': 1, 'cryo-beam': 1 }));
      expect(view.name && view.text, c.id).toBeTruthy();
      expect(view.name + ' ' + view.text).not.toMatch(/\b(base|scrap|focus|gold|lock)\b/i);
      expect(cardIcon(c), `${c.id} has no icon`).not.toBe(unknown);
      expect(hasPicture(c), `${c.id} has no picture for "${c.word}"`).toBe(true);
    }
    expect(WEAPONS.every((w) => weaponIcon(w.id) !== unknown)).toBe(true);
  });
});

describe('Legendary pair hints', () => {
  const card = (id: string) => CARDS.find(c => c.id === id)!;
  const coil = card('rank-arc-coil');
  const loadout: WeaponId[] = ['seeker-missiles', 'arc-coil', 'lance-laser'];

  it('uses the same short names on the pair and its rank cards, preserving the full legacy target', () => {
    const pair = card('pair-thunder-hive');
    expect(targetOf(pair)).toBe('Seeker Missiles + Arc Coil');
    expect(targetOf(pair, true)).toBe('Missiles + Coil');
    expect(targetOf(coil, true)).toBe('Coil');
  });

  it('puts the main gun first even when another partner is closer', () => {
    const state = build({ 'seeker-missiles': 2, 'arc-coil': 1, 'lance-laser': 3 }, { loadout });
    expect(pairHint(coil, state)).toEqual({ name: 'Thunder Hive', progress: 'Missiles 2/3 · Coil 2/3' });
  });

  it('uses the closest partner, counts the full pick and caps both ranks', () => {
    const state = build({ 'seeker-missiles': 4, 'arc-coil': 1, 'lance-laser': 1 }, { loadout: ['arc-coil', 'seeker-missiles', 'lance-laser'] });
    expect(pairHint(coil, state, 3)).toEqual({ name: 'Thunder Hive', progress: 'Coil 3/3 · Missiles 3/3' });
  });

  it('shows an unbuilt partner only in the loadout, and skips owned or unaffected pairs', () => {
    const state = build({ 'arc-coil': 2 }, { loadout: ['arc-coil', 'seeker-missiles'] });
    expect(pairHint(coil, state)?.progress).toBe('Coil 3/3 · Missiles 0/3');
    expect(pairHint(coil, build({ 'arc-coil': 2 }, { loadout: ['arc-coil'] }))).toBeNull();
    expect(pairHint(coil, { ...state, cards: ['pair-thunder-hive'] })).toBeNull();
    expect(pairHint(coil, build({ 'arc-coil': 3, 'seeker-missiles': 2 }, { loadout }))).toBeNull();
    expect(pairHint(card('build-seeker-missiles'), state)).toBeNull();
    expect(pairHint(card('power'), state)).toBeNull();
  });

  it.each(PAIRS)('matches the name and requirement of $name from either side', pair => {
    const weapons = pair.needs!.weapons!;
    for (const id of weapons) {
      const state = build(Object.fromEntries(weapons.map(w => [w, DRAFT.pairRank - 1])), { loadout: [...weapons] });
      const hint = pairHint(card('rank-' + id), state);
      expect(hint?.name).toBe(pair.name);
      expect(hint?.progress).toContain(`${DRAFT.pairRank}/${DRAFT.pairRank}`);
    }
  });
});

describe('fusion hint', () => {
  const hint = (id: string, b: ReturnType<typeof build>) => cardView(id, b).hint;

  it('names the partner that is nearest', () => {
    expect(hint('build-seeker-missiles', build({ 'cryo-beam': 2, 'lance-laser': 1 }))).toMatchObject({ text: 'Green rank 2 + blue rank 2 = Cyan', completes: false });
    expect(hint('build-seeker-missiles', build({ 'cryo-beam': 1, 'lance-laser': 2 }))?.recipe.colour).toBe('yellow');
  });
  it('says so when the card is the last step', () => {
    expect(hint('rank-seeker-missiles', build({ 'seeker-missiles': 1, 'cryo-beam': 2 }))).toMatchObject({ text: 'Unlocks Cyan: Shots slow enemies and go through, for 60%', completes: true });
  });
  it('stays quiet when the card brings no fusion closer', () => {
    expect(hint('rank-seeker-missiles', build({ 'seeker-missiles': 3 }))).toBeNull();
    // Another red weapon is already further along.
    expect(hint('build-siege-rocket', build({ 'lance-laser': 2 }))).toBeNull();
    expect(hint('power', build({}))).toBeNull();
    expect(hint('rank-lance-laser', build({ 'lance-laser': 1 }, { loadout: ['lance-laser', 'siege-rocket'] }))).toBeNull();
    expect(hint('rank-lance-laser', build({ 'lance-laser': 1 }, { fusions: ['yellow', 'magenta'] }))).toBeNull();
  });
  it('lists only fusions the loadout can reach', () => {
    expect(fusionProgress(build({ 'seeker-missiles': 4, 'lance-laser': 1 }, { loadout: ['seeker-missiles', 'lance-laser'] })).map((f) => [f.recipe.colour, f.done, f.ranks])).toEqual([['yellow', false, [1, 2]]]);
  });
});

describe('readouts', () => {
  it('raises the alarm below 30% and never shows 0 while the city stands', () => {
    expect([cityIsLow(30, 100), cityIsLow(29.9, 100), cityIsLow(0, 0)]).toEqual([false, true, true]);
    expect([shownHp(0.2), shownHp(0), shownHp(-3)]).toEqual([1, 0, 0]);
  });
  it('counts down the last fifteen seconds before a boss hits the city', () => {
    const at = (ticks: number) => furyText({ fury: { in: ticks, hit: 20 } } as Parameters<typeof furyText>[0]);
    expect([furyText(null), at(901), at(900), at(61)]).toEqual(['', '', 'Hits city in 15: −20', 'Hits city in 2: −20']);
  });
  it('keeps bars between empty and full', () => {
    expect([barSteps(5, 0), barSteps(-1, 10), barSteps(30, 10), barSteps(5, 10)]).toEqual([0, 0, 1, 0.5]);
  });
  it('shortens numbers without rounding up to the next unit', () => {
    expect([0.4, 999, 999.6, 1250, 9990, 34567, 999999, 1200000].map(shortNumber)).toEqual(['0', '999', '1k', '1.2k', '9.9k', '34k', '999k', '1.2m']);
  });
  it('sorts damage and survives a run without any', () => {
    expect(damageRows({ damageByWeapon: {}, damageByTurret: {}, powerDamage: 0 })).toEqual([]);
    expect(damageRows({ damageByWeapon: { 'cryo-beam': 25, 'lance-laser': 50, 'siege-rocket': 0 }, damageByTurret: { 'missile-rack': 25 }, powerDamage: 0 }).map((r) => [r.id, r.wall, r.percent, r.bar])).toEqual([['lance-laser', false, 50, 1], ['cryo-beam', false, 25, 0.5], ['missile-rack', true, 25, 0.5]]);
  });
  it('says plainly how the run ended', () => {
    const run = { ticks: 1, level: 1, kills: 1, damageByWeapon: {}, hp: 1, fusions: [], cards: [], elites: 0, bosses: [], blocked: 0, config: { seed: 1, stage: 1, endless: false, robot: 'rook', gunTier: 1, loadout: ALL, effects: [], ascension: 0 } } as const;
    expect(resultText({ ...run, won: true, wavesCleared: 15 })).toMatchObject({ title: 'Won', wave: 15 });
    expect(resultText({ ...run, won: false, wavesCleared: 6 })).toMatchObject({ title: 'Lost', wave: 7 });
    expect(resultText({ ...run, won: false, wavesCleared: 15 }).wave).toBe(15);
    expect(resultText({ ...run, won: false, wavesCleared: 31, config: { ...run.config, endless: true } })).toMatchObject({ wave: 32 });
  });
  it('counts taken cards and leaves weapons and fusions to their own lists', () => {
    expect(takenCards(['power', 'build-cryo-beam', 'power', 'fusion-cyan', 'repair']).map((c) => [c.name, c.count])).toEqual([['Heavy rounds', 2], ['Patch team', 1]]);
  });
});

describe('tips', () => {
  const fight = (cards: string[] = [], threats: { kind: string }[] = []) => ({ phase: 'combat' as const, draft: null, cards, threats });
  const choice = (cards: string[] = []) => ({ ...fight(cards), phase: 'draft' as const, draft: { visitor: null, level: 1, worth: 1, offers: ['power'] } });

  it('says once that Rusty fights by himself', () => {
    const tips = createTips();
    expect(tips.update(fight(), 0)).toMatch(/fights by himself/);
    expect(tips.update(fight(), 1000)).toMatch(/fights by himself/);
    expect(tips.update(fight(), 9000)).toBe('');
  });
  it('explains the first card, then families, and the first bomb', () => {
    const tips = createTips();
    expect(tips.update(choice(), 0)).toBe('Tap one for this run');
    expect(tips.update(choice(['power']), 100)).toMatch(/3 cards from one family/);
    expect(tips.update(choice(['power']), 90000)).toMatch(/3 cards from one family/);
    tips.update(fight(['power']), 100000);
    expect(tips.update(choice(['power', 'repair']), 110000)).toBe('');
    expect(tips.update(fight([], [{ kind: 'courier' }]), 120000)).toBe('');
    expect(tips.update(fight([], [{ kind: 'bomb' }]), 130000)).toMatch(/bomb/i);
  });
  it('remembers what was said in the save', () => {
    const seen: string[] = [], memory = { save: { seen }, act({ id }: { id: string }) { seen.push(id); return true; } };
    createTips(memory).update(fight(), 0);
    expect(seen).toEqual(['tip-watch']);
    expect(createTips(memory).update(fight(), 9000)).toBe('');
  });
});

describe('robot skill', () => {
  it('fills the ring while it charges and counts whole seconds', () => {
    const skill = { active: 0, cooldown: 0, cooldownMax: 1200, uses: 0, usesMax: 1 } as Parameters<typeof skillView>[0];
    expect(skillView({ ...skill, uses: 1 })).toEqual({ mode: 'ready', share: 1, seconds: 0 });
    expect(skillView({ ...skill, uses: 1, usesMax: 2, cooldown: 600 })).toEqual({ mode: 'ready', share: 0.5, seconds: 0 });
    expect(skillView({ ...skill, cooldown: 1200 })).toMatchObject({ mode: 'charging', share: 0 });
    expect(skillView({ ...skill, cooldown: 1 })).toMatchObject({ mode: 'charging', seconds: 1 });
    expect(skillView({ ...skill, cooldown: 900, active: 60 }).mode).toBe('active');
  });
});

describe('battle touches', () => {
  const bossWith = (gesture: Gesture): BossState => ({
    ...restingBoss(), trait: restingTrait(), boss: 'rivetmaw', id: 12, second: false, mini: false, stunned: 0,
    attack: { id: 'test', tick: 5, warnTicks: 120, rule: 'all', real: 0,
      marks: [{ x: 90, y: 220, radius: 30, need: 12, lit: 0, open: true, gesture, path: null }] },
  });

  it('only counts quick releases on the current button, ignoring swipes, holds and cancellation', () => {
    const commands: CommandBody[] = [], fingers = new BattleTouches(c => commands.push(c)), boss = bossWith('slide');
    boss.attack = { ...boss.attack!, tap: { x: 160, y: 200, radius: 54, need: 3, lit: 0, open: true, gesture: 'tap', path: null } };
    const live = { boss, tick: 5 };
    fingers.down(1, 160, 200, live);
    fingers.move(1, 189, 200);
    fingers.release(1, 160, 200, live);
    fingers.down(2, 160, 200, live);
    fingers.up(2);
    fingers.down(3, 160, 200, live);
    fingers.release(3, 160, 200, { boss, tick: 36 });
    fingers.down(4, 160, 200, live);
    expect(commands).toEqual([]);
    fingers.release(4, 162, 202, live);
    expect(commands).toEqual([{ kind: 'tap', x: 160, y: 200 }]);
  });

  it('maps the bottom 960 field units at either aspect ratio, rounded and clamped', () => {
    const tall = { left: 10, bottom: 820, width: 360 };
    expect(fieldPoint(tall, 190.4, 180.2)).toEqual({ x: 271, y: 0 });
    expect(fieldPoint(tall, 190, 500)).toEqual({ x: 270, y: 480 });
    expect(fieldPoint(tall, -50, 880)).toEqual({ x: 0, y: 960 });
    expect(fieldPoint({ left: 0, bottom: 640, width: 360 }, 360, 0)).toEqual({ x: 540, y: 0 });
  });

  it('uses the nearest open target, including the middle of a long slide segment', () => {
    const boss = bossWith('slide'), mark = boss.attack!.marks[0]!;
    Object.assign(mark, { path: [{ x: 90, y: 220 }, { x: 90, y: 220 }, { x: 390, y: 220 }, { x: 390, y: 420 }] });
    expect(targetAt(boss, 230, 265)).toBe(mark);
    expect(targetAt(boss, 230, 266)).toBeNull();
    expect(targetAt(boss, 400, 340)).toBe(mark);
    const spot = { x: 225, y: 270, id: 1, radius: 12, left: 50, total: 60 };
    boss.spots.push(spot);
    expect(targetAt(boss, 225, 250)).toBe(spot);
    expect(targetAt(boss, 225, 232)).toBe(mark);
    mark.open = false;
    expect(targetAt(boss, 225, 235)).toBeNull();
    expect(targetAt(boss, 225, 236)).toBe(spot);
    spot.left = 0;
    expect(targetAt(boss, 225, 250)).toBeNull();
  });

  it('repeats resting and moving fingers independently, never faster than three ticks', () => {
    const commands: CommandBody[] = [], fingers = new BattleTouches(c => commands.push(c)), boss = bossWith('hold');
    const update = (tick: number) => fingers.update({ boss, tick });
    fingers.down(5, 92, 220, { boss, tick: 6 });
    fingers.down(7, 93, 220, { boss, tick: 7 });
    fingers.move(7, 110, 210);
    update(8); update(9); update(9); update(10); fingers.up(5); update(12); update(13);
    boss.attack = null; update(16);
    expect(commands).toEqual([
      { kind: 'tap', x: 92, y: 220 }, { kind: 'tap', x: 93, y: 220 },
      { kind: 'tap', x: 92, y: 220, drag: true }, { kind: 'tap', x: 110, y: 210, drag: true },
      { kind: 'tap', x: 110, y: 210, drag: true },
    ]);
  });

  it.each(['slide', 'order'] as const)('a %s track accepts a continuous swipe', gesture => {
    const commands: CommandBody[] = [], fingers = new BattleTouches(c => commands.push(c)), boss = bossWith(gesture);
    fingers.down(5, 92, 220, { boss, tick: 6 });
    for (let tick = 7; tick < 40; tick++) fingers.update({ boss, tick });
    expect(commands).toHaveLength(1);
    fingers.move(5, 99, 220);
    for (let tick = 40; tick < 60; tick++) fingers.update({ boss, tick });
    expect(commands.slice(1)).toEqual([{ kind: 'tap', x: 99, y: 220, drag: true }]);
  });

  it('sends nothing for a finger that rests on a mark that is tapped', () => {
    const commands: CommandBody[] = [], fingers = new BattleTouches(c => commands.push(c)), boss = bossWith('tap');
    fingers.down(5, 92, 220, { boss, tick: 6 });
    for (let tick = 7; tick < 40; tick++) fingers.update({ boss, tick });
    expect(commands).toEqual([{ kind: 'tap', x: 92, y: 220 }]);
  });

  it('hums only while a held finger is on the charging core', () => {
    const fingers = new BattleTouches(() => {}), boss = bossWith('hold');
    const mark = boss.attack!.marks[0]!;
    fingers.down(3, 90, 220, { boss, tick: 0 });
    expect(fingers.charge).toBe(0);
    mark.lit = 6;
    expect(fingers.charge).toBe(0.5);
    fingers.move(3, 300, 300);
    expect(fingers.charge).toBeNull();
    fingers.move(3, 90, 220);
    expect(fingers.charge).toBe(0.5);
    fingers.clear();
    expect(fingers.charge).toBeNull();
  });

  it('keeps a drag that started outside as aim and never repeats a broken spot', () => {
    const commands: CommandBody[] = [], fingers = new BattleTouches(c => commands.push(c)), boss = bossWith('tap');
    boss.spots.push({ x: 240, y: 345, id: 1, radius: 17, left: 10, total: 30 });
    fingers.down(1, 240, 340, { boss, tick: 10 });
    fingers.down(2, 500, 450, { boss, tick: 11 });
    fingers.move(2, 90, 220); fingers.move(1, 230, 355);
    fingers.update({ boss, tick: 20 }); fingers.clear(); fingers.move(2, 30, 410);
    expect(commands).toEqual([{ kind: 'tap', x: 240, y: 340 }, { kind: 'aim', x: 500, y: 450 }, { kind: 'aim', x: 90, y: 220 }]);
  });

  it('remembers each move once and lets it interrupt the first boss tip', () => {
    const seen: string[] = [], memory = { save: { seen }, act({ id }: { id: string }) { seen.push(id); return true; } };
    const tips = createTips(memory);
    const fight = (gesture: Gesture) => ({ boss: bossWith(gesture), phase: 'combat' as const, draft: null, cards: [], threats: [] });
    expect(tips.update(fight('tap'), 0)).toBe('Tap each mark once');
    expect(tips.update(fight('slide'), 900)).toBe('Trace the line to counter');
    expect(tips.update(fight('order'), 2100)).toBe('Swipe through the numbers');
    expect(tips.update(fight('hold'), 3200)).toBe('Hold the core to counter');
    expect(createTips(memory).update(fight('hold'), 0)).toBe('');
    expect(seen).toEqual(['tip-boss', 'tip-slide', 'tip-order', 'tip-hold']);
  });
});
