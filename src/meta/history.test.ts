import { expect, it } from 'vitest';
import type { GameView, RunResult, Speed } from '../contracts';
import { Session } from '../game/session';
import { createSim } from '../sim';
import { createMeta } from './index';
import { loadHistory, recordRun, report, summary, type HistoryRun } from './history';
import { loadRun, storeRun } from './run';
import { loadSave, toText, type Box } from './save';

function memory() {
  const data = new Map<string, string>();
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem(k: string, v: string) { data.set(k, v); } };
}

const run: HistoryRun = {
  stage: 1, endless: false, wave: 15, won: true, left: false, bossLeft: 0, seconds: 162, speed: 2,
  robot: 'rook', build: 0, form: 5, power: 1234, main: 'siege-rocket',
  taken: ['power', 'power', 'plan-fire'], passed: ['repair', 'power'], hurtBy: { bolt: 3 }, damageByWeapon: { 'siege-rocket': 101.2 },
};

it('keeps 60 recent runs in one separate versioned key and rejects foreign fields and bad data', () => {
  const box = memory();
  for (let i = 0; i <= 60; i++) recordRun(box, { ...run, seconds: i });
  expect(loadHistory(box).map(r => r.seconds)).toEqual(Array.from({ length: 60 }, (_, i) => i + 1));
  expect([...box.data.keys()]).toEqual(['prismwatch.history']);
  const key = 'prismwatch.history';
  for (const text of ['{', 'null', '{"version":2,"runs":[]}', JSON.stringify({ version: 2, runs: [run] })]) {
    box.setItem(key, text);
    expect(loadHistory(box)).toEqual([]);
  }
  const invalid = [null, 1, {}, ...[{ seconds: -1 }, { stage: 0 }, { bossLeft: 1.1 }, { timestamp: 123 },
    { damageByWeapon: undefined }, { taken: ['unknown'] }, { hurtBy: { secret: 1 } }, { damageByWeapon: { popgun: -1 } }].map(change => ({ ...run, ...change }))];
  // The version before wrote a side path into every run.
  box.setItem(key, JSON.stringify({ version: 1, runs: [{ ...run, side: null }, { ...run, side: 'blade' }] }));
  expect(loadHistory(box)).toEqual([run, run]);
  box.setItem(key, JSON.stringify({ version: 1, runs: [...invalid, run] }));
  expect(loadHistory(box)).toEqual([run]);
  expect(report(loadHistory(box))).not.toMatch(/timestamp|secret|unknown/);
});

it('summarises a win streak, decisions, damage, time and attempts separately from Endless', () => {
  expect(summary([])).toMatchObject({ runs: 0, averageSeconds: 0, breakthrough: null });
  const runs = [run, run, { ...run, won: false, left: true, seconds: 42, bossLeft: null, hurtBy: undefined },
    { ...run, won: false, endless: true, bossLeft: null, hurtBy: { scout: 10 } }];
  expect(summary(runs)).toMatchObject({ runs: 4, wins: 2, bestStreak: 2, left: 1, tries: { 1: 3 }, averageSeconds: 132,
    favourites: [{ id: 'power', count: 8 }, { id: 'plan-fire', count: 4 }], breakthrough: { id: 'scout', damage: 10 } });
  expect(report(runs)).toContain('8/12');
  expect(report(runs)).toContain('Endless runs · 1');
});

it('ignores denied reads and full writes, and makes room for progress first', () => {
  const denied = () => { throw Error('Storage unavailable'); };
  const refused = { getItem: denied, setItem: denied };
  expect(loadHistory(refused)).toEqual([]);
  recordRun(refused, run);
  recordRun({ getItem: () => null, setItem: denied }, run);
  const box = memory(), meta = createMeta(box);
  const before = meta.exportText();
  recordRun(box, run);
  expect(meta.exportText()).toBe(before);
  const write = box.setItem;
  box.setItem = (k, v) => {
    if (k.startsWith('prismwatch.v6') && box.getItem('prismwatch.history')) denied();
    write(k, v);
  };
  meta.act({ kind: 'settings', settings: { speed: 4 } });
  expect(meta.saved).toBe(true);
  expect(loadSave(box).settings.speed).toBe(4);
  expect(loadHistory(box)).toEqual([]);
});

function game(storage: Box, speed: Speed = 2) {
  let settings = { speed, autoAim: true };
  const meta = createMeta(storage), results: RunResult[] = [];
  const session = new Session({
    storage, createSim, newRun: () => meta.runConfig({ stage: 1, endless: false, seed: 79 }),
    settings: () => settings, onSettings(next) { settings = { ...settings, ...next }; }, onResult(result) { meta.finish(result); results.push(result); }, onLeave() {},
    onSnapshot(snapshot) { if (snapshot && snapshot.tick) storeRun(storage, { ...snapshot, outfit: meta.info.outfit }); },
  });
  const view: GameView = { fps: 60, onFrame: null, ready: Promise.resolve(), reset() {}, destroy() {}, prepare: () => Promise.resolve() };
  session.attach(view, { update() {}, reset() {}, destroy() {} });
  return { session, results, meta, frame: () => view.onFrame!(1 / 30) };
}

it('replays draft history and replaces a leave once after a verified reload, even with a changed save', async () => {
  const box = memory(), first = game(box), { actions, state } = first.session;
  const power = first.meta.info.power;
  for (let i = 0; !state.draft && i < 2000; i++) first.frame();
  const old = [...state.draft!.offers];
  actions.send({ kind: 'reroll' });
  const banned = state.draft!.offers[0]!;
  actions.send({ kind: 'ban', card: banned });
  const [card, ...passed] = state.draft!.offers;
  actions.send({ kind: 'pick', card: card! });
  actions.setSpeed(4);
  first.frame();
  actions.leave();
  actions.leave();
  expect(loadHistory(box)).toMatchObject([{ left: true, speed: 4, seconds: 10, taken: [card], passed: [...old, banned, ...passed] }]);
  const saved = loadRun(box)!;
  expect(first.meta.importText(toText({ ...first.meta.save, levels: { ...first.meta.save.levels, gun: 12 } }))).toBe(true);
  const next = game(box, 4);
  expect(next.meta.info.power).toBeGreaterThan(power);
  expect(await next.session.resume({ ...saved, hash: saved.hash ^ 1 })).toBe(false);
  expect(loadHistory(box)).toHaveLength(1);
  expect(await next.session.resume(saved)).toBe(true);
  expect(loadHistory(box)).toEqual([]);
  next.session.actions.setPaused(false);
  for (let i = 0; !next.results.length && i < 10000; i++) {
    if (next.session.state.draft) next.session.actions.send({ kind: 'skip' });
    next.frame();
  }
  next.frame();
  expect(next.results).toHaveLength(1);
  const result = next.results[0]!;
  // He may live long enough to choose a road as well.
  expect(loadHistory(box)).toMatchObject([{ won: result.won, wave: result.wavesCleared + 1, left: false, taken: expect.arrayContaining([card]) as string[],
    power, hurtBy: result.hurtBy, damageByWeapon: result.damageByWeapon, seconds: Math.round(10 + (result.ticks - 1200) / 240) }]);
  expect(loadHistory(box)[0]!.passed.slice(0, old.length + 1 + passed.length)).toEqual([...old, banned, ...passed]);
  expect(next.meta.save.runs).toBe(1);
});

it('ignores the idle Home session, counts a restart in battle and never pays a left run', () => {
  const box = memory(), { session, frame, meta } = game(box);
  session.actions.restart();
  expect(loadHistory(box)).toEqual([]);
  frame();
  session.actions.restart();
  expect(loadHistory(box)).toMatchObject([{ left: true, won: false }]);
  expect(meta.save.runs).toBe(0);
});

it('keeps a voluntary Endless cash-out distinct from a defeat', () => {
  const box = memory();
  recordRun(box, { ...run, endless: true, won: false, cashedOut: true, bossLeft: null });
  expect(report(loadHistory(box))).toContain('wave 15, cashed out');
});
