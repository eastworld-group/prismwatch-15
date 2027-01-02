import { expect, it, vi } from 'vitest';
import type { GameView, RunConfig } from '../contracts';
import { createFakeSim } from '../dev/fakeSim';
import { loadRun, storeRun, type StoredRun } from '../meta/run';
import { createSim } from '../sim';
import { Session } from './session';

const config: RunConfig = { turrets: [], seed: 7, stage: 1, robot: 'rook', loadout: ['seeker-missiles'],
  effects: [], endless: false, gunTier: 1, ascension: 0 };

function phone(factory = createSim) {
  const snapshots: (StoredRun | null)[] = [];
  const settings = vi.fn(), update = vi.fn();
  const session = new Session({
    mobile: true, createSim: factory, newRun: () => config, settings: () => ({ speed: 4 }),
    onSettings: settings, onSnapshot: run => snapshots.push(run), onResult() {}, onLeave() {},
  });
  const view: GameView = { ready: Promise.resolve(), fps: 60, onFrame: null, reset() {}, destroy() {}, async prepare() {} };
  session.attach(view, { update, reset() {}, destroy() {} });
  return { session, snapshots, settings, update, frame: (seconds: number) => view.onFrame!(seconds)! };
}

it('saves before a missed lifecycle event can spend combat ticks and waits for Resume', async () => {
  const { session, frame, snapshots, update } = phone();
  frame(1 / 60);
  session.actions.send({ kind: 'aim', x: 234, y: 432 });
  const tick = session.state.tick, hash = session.hash;
  expect(frame(90).paused).toBe(true);
  expect(update).toHaveBeenLastCalledWith(session.state, expect.objectContaining({ paused: true }));
  expect(frame(45).paused).toBe(true);
  expect(session.state.tick).toBe(tick);
  expect(snapshots).toHaveLength(2);
  expect(snapshots[1]).toMatchObject({ tick, hash });

  const slots = new Map<string, string>();
  const box = { getItem: (key: string) => slots.get(key) ?? null, setItem: (key: string, value: string) => { slots.set(key, value); } };
  expect(storeRun(box, snapshots[1]!)).toBe(true);
  const copy = phone();
  expect(await copy.session.resume(loadRun(box)!)).toBe(true);
  expect(copy.frame(3).paused).toBe(true);
  for (const game of [session, copy.session]) game.actions.setPaused(false);
  frame(1 / 60);
  copy.frame(1 / 60);
  expect(session.state.tick).toBe(tick + 4);
  expect(copy.session.hash).toBe(session.hash);
});

it('drops late speed and aim releases between suspension and the first paused paint', () => {
  const { session, settings, frame } = phone();
  frame(1 / 60);
  session.actions.setPaused(true);
  const before = session.replay();
  session.actions.setSpeed(1);
  session.actions.send({ kind: 'speed', speed: 2 });
  session.actions.send({ kind: 'auto-aim', enabled: false });
  expect(settings).not.toHaveBeenCalled();
  expect(session.replay()).toEqual(before);
  expect(frame(0)).toMatchObject({ paused: true, speed: 4 });
  session.actions.setPaused(false);
  session.actions.setSpeed(1);
  session.actions.send({ kind: 'auto-aim', enabled: false });
  expect(settings.mock.calls).toEqual([[{ speed: 1 }], [{ autoAim: false }]]);
});

it('keeps the frame cap on ordinary stalls and lets players read a draft indefinitely', () => {
  const { session, frame } = phone(createFakeSim);
  expect(frame(0.3).paused).toBe(false);
  expect(session.state.tick).toBe(8);
  for (let i = 0; i < 185; i++) frame(1 / 60);
  expect(session.state.phase).toBe('draft');
  const draft = session.state.draft;
  expect(frame(60).paused).toBe(false);
  session.actions.setPaused(true);
  session.actions.send({ kind: 'pick', card: 'tenth-shot' });
  expect(frame(10).paused).toBe(true);
  expect(session.state.draft).toBe(draft);
  session.actions.setPaused(false);
  session.actions.send({ kind: 'pick', card: 'tenth-shot' });
  expect(frame(0).state.phase).toBe('combat');
});
