import { describe, expect, it, vi } from 'vitest';
import { restingBoss, restingTrait, STRETCHES } from '../data';
import { createSim } from '../sim';
import type { CreateSim, BossState, GameUi, GameView, RunConfig, RunResult, SimEvent, SimState, Speed } from '../contracts';
import { createFakeSim } from '../dev/fakeSim';
import { loadRun, storeRun, type StoredRun } from '../meta/run';
import { Rng } from '../sim/rng';
import { Session } from './session';

const config: RunConfig = { turrets: [], seed: 7, stage: 1, robot: 'rook', loadout: ['seeker-missiles', 'lance-laser'], effects: [], endless: false, gunTier: 1, ascension: 0 };

function play(speed: Speed, factory: CreateSim = createFakeSim, start = config, autoAim = false) {
  let settings = { speed, autoAim };
  const snapshots: (StoredRun | null)[] = [];
  const results: RunResult[] = [];
  const session = new Session({ createSim: factory, newRun: () => start, onSnapshot: run => snapshots.push(run), settings: () => settings, onSettings(next) { settings = { ...settings, ...next }; }, onResult: (r) => results.push(r), onLeave() {} });
  const view: GameView = { onFrame: null, fps: 60, ready: Promise.resolve(), reset() {}, destroy() {}, prepare: () => Promise.resolve() };
  const ui: GameUi = { update() {}, reset() {}, destroy() {} };
  session.attach(view, ui);
  return { session, view, results, snapshots, frames: (n: number) => { for (let i = 0; i < n; i++) view.onFrame!(1 / 60); } };
}

describe('Session', () => {
  it('numbers every command in order', () => {
    const { session, frames } = play(4);
    frames(10);
    session.actions.send({ kind: 'aim', x: 200, y: 200 });
    frames(10);
    expect(session.state.tick).toBe(80);
    expect(session.state.aim).toMatchObject({ x: 200, y: 200 });
    expect(session.replay().commands).toEqual([
      { kind: 'speed', speed: 4, tick: 0, seq: 0 },
      { kind: 'auto-aim', enabled: false, tick: 0, seq: 1 },
      { kind: 'aim', x: 200, y: 200, tick: 40, seq: 2 },
    ]);
  });

  it('replays speed changes and hand overrides at the same ticks with the same hash', () => {
    const { session, frames } = play(1, createSim);
    session.actions.send({ kind: 'auto-aim', enabled: true });
    frames(90);
    session.actions.setSpeed(2);
    session.actions.send({ kind: 'aim', x: 250, y: 100 });
    frames(40);
    session.actions.setSpeed(4);
    frames(25);
    const replay = session.replay(), copy = createSim(replay.config);
    expect(replay.commands.filter(c => c.kind === 'speed').map(c => [c.tick, c.speed]))
      .toEqual([[0, 1], [90, 2], [170, 4]]);
    for (const command of replay.commands) copy.send(command);
    for (let tick = 0; tick < session.state.tick; tick++) copy.step();
    expect(copy.state.aim.speed).toBe(4);
    expect(copy.hash()).toBe(session.hash);
  });

  it('holds a duel offscreen for its warning before spending any attack time at x4', () => {
    const { session, frames } = play(4, createSim, { ...config, revision28:true, revision30:true });
    const state = session.state as SimState;
    state.wave = 15;
    frames(1);
    expect(state.boss?.duel).toBeDefined();
    const started = state.waveTick;
    frames(95);
    expect(state.waveTick).toBe(started);
    expect(state.boss!.attack).toBeNull();
    frames(8);
    expect(state.waveTick).toBeGreaterThan(started);
  });

  it('keeps a complete entrance at x4 then returns to fast play', () => {
    const { session, frames } = play(4, createSim), state = session.state as SimState;
    state.wave = 15;
    frames(89);
    expect(state.waveTick).toBe(89);
    expect(state.boss?.attack).toBeNull();
    frames(1);
    expect(state.boss?.attack?.marks[0]?.gesture).toBe('hold');
    frames(1);
    expect(state.waveTick).toBe(91);
    expect(state.aim.speed).toBe(4);
  });

  it('drops to x1 only while a boss warns', () => {
    const { session, frames } = play(4), state = session.state as SimState;
    const boss: BossState = { boss: 'rivetmaw', mini: false, ...restingBoss(), trait: restingTrait(), id: 1, second: false, stunned: 0, attack: { id: 'cannon', rule: 'all', real: 0, tick: 0, warnTicks: 120, marks: [] } };
    state.boss = boss;
    frames(10);
    expect(state.tick).toBe(10);
    boss.attack = null;
    frames(10);
    expect(state.tick).toBe(50);
  });

  it('ends the frame on the tick a boss begins to warn', () => {
    const { session, view, frames } = play(4), state = session.state as SimState;
    const boss: BossState = { boss: 'rivetmaw', mini: false, id: 1, second: false, stunned: 0, attack: null, ...restingBoss(), trait: restingTrait() };
    // The fake sim has no boss of its own, so the warning starts when the second tick is counted.
    let tick = state.tick;
    Object.defineProperty(state, 'tick', { get: () => tick, set: (n: number) => { tick = n; if (n === 2) boss.attack = { id: 'cannon', rule: 'all', real: 0, tick: 0, warnTicks: 120, marks: [] }; } });
    state.boss = boss;
    view.onFrame!(1 / 30);
    expect(tick).toBe(2);
    frames(1);
    expect(tick).toBe(3);
  });

  it('stops at a draft in the middle of an x4 frame', () => {
    const { session, frames } = play(4);
    frames(185);
    expect(session.state.phase).toBe('draft');
    const at = session.state.tick;
    frames(20);
    expect(session.state.tick).toBe(at);
    session.actions.send({ kind: 'pick', card: 'tenth-shot' });
    expect(session.state.phase).toBe('combat');
  });

  it('does not move while paused, and stamps commands so they can be replayed', () => {
    const { session, frames } = play(2);
    frames(5);
    session.actions.setPaused(true);
    frames(50);
    expect(session.state.tick).toBe(10);
    session.actions.setPaused(false);
    session.actions.send({ kind: 'skill' });
    expect(session.replay().commands).toEqual([
      { kind: 'speed', speed: 2, tick: 0, seq: 0 },
      { kind: 'auto-aim', enabled: false, tick: 0, seq: 1 },
      { kind: 'skill', tick: 10, seq: 2 },
    ]);
  });

  it('reads the speed again for every run and defaults to Auto', () => {
    let settings: { speed: Speed } = { speed: 1 };
    const session = new Session({ createSim: createFakeSim, newRun: () => config, settings: () => settings, onResult() {}, onLeave() {} });
    settings = { speed: 4 };
    session.actions.restart();
    expect(session.replay().commands).toEqual([
      { kind: 'speed', speed: 4, tick: 0, seq: 0 },
      { kind: 'auto-aim', enabled: true, tick: 0, seq: 1 },
    ]);
  });
});

type Game = ReturnType<typeof play>;

const campaign: RunConfig = {
  ...config, gunTier: 2, stage: 2,
  effects: [{ kind: 'stat', stat: 'damage', amount: 16 }, { kind: 'flat', flat: 'base-hp', amount: 10000 }, { kind: 'flat', flat: 'rerolls', amount: 3 }],
};

function advance({ session, frames }: Game) {
  const { draft, tick } = session.state;
  if (tick > 60000) throw new Error('Run did not finish');
  if (draft) session.actions.send({ kind: 'pick', card: draft.offers[0]! });
  else frames(1);
}

function pause(game: Game) {
  game.session.actions.setPaused(true);
  const run = game.snapshots.at(-1)!;
  game.session.actions.setPaused(false);
  return run;
}

function reachDraft(game: Game, choices: number) {
  while (!game.results.length) {
    if (game.session.state.draft && choices-- === 0) return;
    advance(game);
  }
  throw new Error('No draft before run end');
}

describe('continue', () => {
  it('pays a finished run before its checkpoint goes', () => {
    const order: string[] = [];
    const session = new Session({ createSim: createFakeSim, newRun: () => ({ ...config, endless: true }), onSnapshot: run => order.push(run ? 'kept' : 'cleared'), settings: () => ({ speed: 4, autoAim: true }), onSettings() {}, onResult: () => order.push('paid'), onLeave() {} });
    (session as unknown as { complete(r: object): void }).complete({});
    expect(order.slice(-2)).toEqual(['paid', 'cleared']);
  });

  it('clears a loss once and never snapshots the results screen', () => {
    const result = vi.fn();
    const game = play(4, cfg => {
      const sim = createSim(cfg);
      return { ...sim, result: () => { result(); return sim.result(); } };
    }, { ...config, robot: 'rusty', loadout: ['popgun'], stage: 10 });
    while (!game.results.length) advance(game);
    expect(game.results[0]?.won).toBe(false);
    game.session.actions.setPaused(true);
    game.frames(3);
    expect(result).toHaveBeenCalledTimes(1);
    expect(game.snapshots.at(-1)).toBeNull();
    expect(game.snapshots.filter(run => run === null)).toHaveLength(1);
  });

  it('rejects a missing draft action without getting stuck or replacing the session', async () => {
    const game = play(4, createSim, campaign);
    reachDraft(game, 0);
    const run = pause(game);
    expect(await game.session.resume({ ...run, tick: run.tick + 1 })).toBe(false);
    expect(game.session.hash).toBe(run.hash);
    expect(game.results).toHaveLength(0);
  });

  it('keeps the current game on mismatch, and a left run waits for the player', async () => {
    const game = play(1, createSim), { session, snapshots, frames } = game;
    expect(snapshots[0]).toMatchObject({ tick: 0, wave: 1 });
    frames(60);
    const run = pause(game);
    frames(10);
    const before = session.hash;
    expect(await session.resume({ ...run, hash: run.hash + 1 })).toBe(false);
    expect(session.hash).toBe(before);
    frames(1);
    expect(session.state.tick).toBe(71);
    session.actions.leave();
    const kept = snapshots.at(-1), count = snapshots.length;
    expect(kept).toMatchObject({ tick: 71 });
    session.actions.setPaused(true);
    expect(snapshots).toHaveLength(count);
  });

  it.each([1, 4] as const)('matches uninterrupted play through the boss at x%i', async speed => {
    const game = play(speed, createSim, campaign), { session, frames, snapshots } = game;
    const rng = new Rng(42 + speed);
    session.actions.send({ kind: 'auto-aim', enabled: true });
    frames(20 + rng.int(100));
    session.actions.send({ kind: 'aim', x: 212, y: 312 });
    const midWave = pause(game);
    const choices = rng.int(4);
    reachDraft(game, choices);
    expect(snapshots.at(-1)?.tick).toBe(session.state.tick);
    session.actions.send({ kind: 'reroll' });
    const draft = snapshots.at(-1)!;
    expect(draft.commands.at(-1)?.kind).toBe('reroll');
    advance(game);
    expect(snapshots.at(-1)?.commands.at(-1)?.kind).toBe('pick');
    // The small boss can fall during its first warning.
    const warns = () => session.state.boss?.attack && !session.state.boss.mini;
    while (!warns() && !game.results.length) advance(game);
    frames(1 + rng.int(15));
    expect(session.state.boss?.attack).toBeTruthy();
    const warning = pause(game);
    while (!game.results.length) advance(game);
    for (let wave = 1; wave <= game.results[0]!.wavesCleared; wave++) {
      // The calm road here is a short cut, which leaves out a wave.
      expect(snapshots.some(run => run?.wave === wave) || STRETCHES.some(s => s.skip === wave), `wave ${wave}`).toBe(true);
    }
    expect(snapshots.at(-1)).toBeNull();
    expect(game.results[0]?.won).toBe(true);
    for (const run of [midWave, draft, warning]) {
      const slots = new Map<string, string>();
      const box = { getItem: (key: string) => slots.get(key) ?? null, setItem: (key: string, value: string) => { slots.set(key, value); } };
      storeRun(box, run);
      const copy = play(speed, createSim, config, true);
      expect(await copy.session.resume(loadRun(box)!)).toBe(true);
      expect(copy.results).toHaveLength(0);
      expect(copy.view.onFrame!(1)).toMatchObject({ paused: true, speed, events: [] });
      expect(copy.session.hash).toBe(run.hash);
      copy.session.actions.setPaused(false);
      if (run === midWave) {
        reachDraft(copy, choices);
        copy.session.actions.send({ kind: 'reroll' });
      }
      while (!copy.results.length) advance(copy);
      expect(copy.session.hash).toBe(session.hash);
      expect(copy.session.replay()).toEqual(session.replay());
    }
  });
});

describe('battle presentation', () => {
  it('goes on with the speed and aim that were chosen in the menu meanwhile, and saves only what is changed in battle', async () => {
    let settings: { speed: Speed; autoAim: boolean } = { speed: 1, autoAim: true };
    let kept: StoredRun | null = null;
    const session = new Session({ createSim, newRun: () => config, settings: () => settings, onSnapshot(run) { kept = run; },
      onSettings(next) { settings = { ...settings, ...next }; }, onResult() {}, onLeave() {} });
    session.actions.setPaused(true);
    session.actions.leave();
    settings = { speed: 2, autoAim: false };
    expect(await session.resume(kept!)).toBe(true);
    expect(session.replay().commands.slice(-2)).toMatchObject([{ kind: 'speed', speed: 2 }, { kind: 'auto-aim', enabled: false }]);
    session.actions.setSpeed(4);
    expect(settings).toEqual({ speed: 4, autoAim: false });
  });

  it('saves the aim switch with speed and reads it on restart', () => {
    let settings: { speed: Speed; autoAim: boolean } = { speed: 2, autoAim: true };
    const session = new Session({ createSim: createFakeSim, newRun: () => config, settings: () => settings,
      onSettings(next) { settings = { ...settings, ...next }; }, onResult() {}, onLeave() {} });
    session.actions.send({ kind: 'auto-aim', enabled: false });
    expect(settings).toEqual({ speed: 2, autoAim: false });
    session.actions.setSpeed(4);
    expect(settings).toEqual({ speed: 4, autoAim: false });
    session.actions.restart();
    expect(session.replay().commands[1]).toMatchObject({ kind: 'auto-aim', enabled: false });
  });

  it.each([['hull', 270, true], ['bolt', 240, false], ['enemy', 270, false]] as const)('keeps the boss only after a lethal %s hit', (source, x, visible) => {
    const { session, view } = play(4, cfg => {
      const sim = createFakeSim(cfg), s = sim.state as SimState;
      s.boss = { ...restingBoss(), trait: restingTrait(), boss: 'rivetmaw', mini: false, second: false, id: 5, stunned: 0, attack: null };
      s.enemies.count = 1; s.enemies.id[0] = 5; s.enemies.x[0] = 270;
      return { ...sim, step() { s.phase = 'lost'; s.tick++; s.hp = 0; },
        drainEvents(into) { into.push({ kind: 'base-hit', tick: 0, enemy: source === 'enemy' ? 'scout' : null, x, amount: 1, hp: 0 }); } };
    });
    for (let i = 0; i < 10; i++) expect(!!view.onFrame!(1 / 60)!.state.boss).toBe(visible);
    expect(session.state.boss?.id).toBe(5);
  });

  it.each(['mini', 'endless', 'leave'])('holds the draft behind the %s exit at x4 without changing the sim', kind => {
    const events: SimEvent[] = [];
    let simState: SimState;
    const { session, frames, view } = play(4, cfg => {
      const sim = createFakeSim(cfg);
      const s = simState = sim.state as SimState;
      s.boss = { ...restingBoss(), trait: restingTrait(), boss: 'rivetmaw', mini: kind !== 'endless', second: false, id: 5, stunned: 0, attack: null };
      return { ...sim, step() {
        s.tick++; s.phase = 'draft'; s.boss = null;
        s.draft = { visitor: null, offers: ['power'], worth: 1, level: 1 };
        const at = { x: 270, y: 240, tick: 0 };
        if (kind === 'mini') events.push({ ...at, kind: 'death', id: 5, enemy: 'rivetmaw', light: 1, elite: true });
        else events.push({ ...at, kind: kind === 'leave' ? 'boss-leave' : 'boss-death', boss: 'rivetmaw' });
      }, drainEvents(into) { into.push(...events.splice(0)); } };
    }, { ...config, endless: kind === 'endless' });
    const start = view.onFrame!(1 / 30)!;
    expect(start.events).toHaveLength(1);
    expect(start.state).toMatchObject({ phase: kind === 'leave' ? 'combat' : 'won', draft: null, tick: 1 });
    expect(session.state.phase).toBe('combat');
    expect(simState!.phase).toBe('draft');
    session.actions.send({ kind: 'pick', card: 'power' });
    expect(session.replay().commands).toHaveLength(2);
    frames(kind === 'endless' ? 220 : kind === 'mini' ? 130 : 75);
    expect(session.state.draft).toBeNull();
    frames(20);
    expect(session.state).toMatchObject({ phase: 'draft', tick: 1 });
  });
});

it('only banks a paused Endless run after a clear, exactly once, and removes Continue', () => {
  for (const endless of [false, true]) {
    const { session, results, snapshots } = play(4, createSim, { ...config, endless });
    const state = session.state as SimState;
    session.actions.setPaused(true);
    session.actions.cashOut?.();
    expect(results).toHaveLength(0);
    session.actions.setPaused(false);
    state.wave = 226;
    state.kills = 700;
    state.coins = 2300;
    session.actions.cashOut?.();
    expect(results).toHaveLength(0);
    session.actions.setPaused(true);
    session.actions.cashOut?.();
    session.actions.cashOut?.();
    expect(results).toHaveLength(endless ? 1 : 0);
    if (endless) {
      expect(results[0]).toMatchObject({ won: false, cashedOut: true, cashOutWave: 226, coins: 2300, wavesCleared: 225 });
      expect(snapshots.at(-1)).toBeNull();
    }
  }
});

it('ignores late releases during an interruption at 4×, including an open draft', () => {
  const { session, frames } = play(4);
  frames(4);
  session.actions.setPaused(true);
  const before = session.replay();
  session.actions.send({ kind: 'tap', x: 270, y: 500 });
  frames(2);
  expect(session.replay()).toEqual(before);
  session.actions.setPaused(false);
  frames(185);
  const draft = session.state.draft;
  expect(draft).toBeTruthy();
  session.actions.setPaused(true);
  session.actions.send({ kind: 'pick', card: 'tenth-shot' });
  expect(session.state.draft).toBe(draft);
  session.actions.setPaused(false);
  session.actions.send({ kind: 'pick', card: 'tenth-shot' });
  expect(session.state.phase).toBe('combat');
});
