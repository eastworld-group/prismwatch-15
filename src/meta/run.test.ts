import { describe, expect, it } from 'vitest';
import { clearRun, canUpdate, loadRun, REPLAY_VERSION, storeRun, type StoredRun } from './run';

const run: StoredRun = {
  version: REPLAY_VERSION, tick: 36000, wave: 30, hash: 0xffffffff,
  config: { seed: 3, stage: 1, endless: true, robot: 'rusty', gunTier: 0, loadout: ['popgun'], effects: [], ascension: 0, turrets: [] },
  commands: Array.from({ length: 18000 }, (_, seq) => ({ kind: 'aim', tick: seq * 2, seq, x: 321, y: 455 })),
};

function storage() {
  const values = new Map<string, string>();
  return { getItem: (key = 'prismwatch.run') => values.get(key) ?? '', setItem: (key: string, value: string) => { values.set(key, value); } };
}

describe('stored runs', () => {
  it('blocks updates for a waiting battle in memory or another tab', () => {
    const box = storage();
    expect(canUpdate(box, run)).toBe(false);
    storeRun(box, { ...run, commands: [] });
    expect(canUpdate(box, null)).toBe(false);
    clearRun(box);
    expect(canUpdate(box, null)).toBe(true);
  });

  it('fits ten minutes of aiming every other tick in 600 kB of UTF-16', () => {
    const box = storage();
    expect(storeRun(box, run)).toBe(true);
    expect(box.getItem().length * 2).toBeLessThan(600000);
    expect(loadRun(box)).toEqual(run);
    clearRun(box);
    expect(loadRun(box)).toBeNull();
  });

  it('rejects corruption, invalid metadata and other replay versions', () => {
    const box = storage();
    storeRun(box, run);
    box.setItem('prismwatch.run', box.getItem().replace('321', '322'));
    expect(loadRun(box)).toBeNull();
    for (const change of [{ version: REPLAY_VERSION + 1 }, { tick: -1 }, { wave: 0 }, { hash: NaN }]) {
      storeRun(box, { ...run, commands: [], ...change });
      expect(loadRun(box)).toBeNull();
    }
  });

  it('knows a run from before the versions and reports an incompatible run once', () => {
    const box = storage();
    const legacy = { ...run, version: undefined, build: 'index-Bv0x9.js', commands: [] };
    storeRun(box, legacy as unknown as StoredRun);
    // Those were made with the first rules.
    expect(loadRun(box)).toBeNull();
    storeRun(box, { ...run, version: REPLAY_VERSION + 1, commands: [] });
    let notices = 0;
    const invalid = () => { notices++; clearRun(box); };
    expect(loadRun(box, invalid)).toBeNull();
    expect(loadRun(box, invalid)).toBeNull();
    expect(notices).toBe(1);
  });

  it('tolerates inaccessible storage', () => {
    const fail = () => { throw new Error('denied'); };
    const box = { getItem: fail, setItem: fail };
    expect(storeRun(box, run)).toBe(false);
    expect(loadRun(box)).toBeNull();
    expect(() => clearRun(box)).not.toThrow();
  });
});

it('recovers a duel after rollback clears the primary slot, until deliberately ended', () => {
  const box = storage();
  const duel = { ...run, commands: [], config: { ...run.config, revision28: true, endless: false } };
  expect(storeRun(box, duel)).toBe(true);
  box.setItem('prismwatch.run', '');
  expect(canUpdate(box, null)).toBe(false);
  expect(loadRun(box)).toEqual(duel);
  clearRun(box);
  expect(loadRun(box)).toBeNull();
  expect(canUpdate(box, null)).toBe(true);
});

it('prefers the newer active battle over a recovery copy', () => {
  const box = storage();
  storeRun(box, { ...run, commands: [], config: { ...run.config, revision28: true } });
  storeRun(box, { ...run, tick: 800, commands: [] });
  expect(loadRun(box)?.tick).toBe(800);
  box.setItem('prismwatch.run', '');
  expect(loadRun(box)).toBeNull();
});

it('recovers a damaged nonempty primary checkpoint', () => {
  const box = storage(), original = { ...run, config: { ...run.config, revision28:true }, commands: [] };
  expect(storeRun(box, original)).toBe(true);
  box.setItem('prismwatch.run','truncated');
  expect(loadRun(box)).toEqual(original);
});
