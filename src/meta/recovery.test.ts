import { expect, it } from 'vitest';
import type { Save } from '../contracts';
import { CRATES_KEPT } from '../data';
import { createMeta } from './index';
import { clean, DAMAGED, fromText, initialSave, loadSave, newSave, pack, readSave, storeSave, toText, unpack } from './save';

const a = 'prismwatch.v6.a', b = 'prismwatch.v6.b';
const old = 'prismwatch.v2.b';
const encoded = (value: object) => pack(value as Save);
function memory() {
  const data = new Map<string, string>();
  return {
    data,
    getItem(key: string) { return data.get(key) ?? null; },
    setItem(key: string, text: string) { data.set(key, text); },
  };
}

it('survives damage immediately after migration without paying the weapon refund again', () => {
  const box = memory();
  const v3 = { version: 3, revision: 42, coins: 17, seen: ['🚀 ⚙ é'], paths: { blade: 11 }, weapons: { 'buzz-blade': { level: 3 } } };
  box.setItem(old, encoded(v3));
  const first = createMeta(box).save;
  expect(first).toMatchObject({ version: 6, revision: 1, coins: 67, worn: { gun: 'nix-0:3' } });
  box.setItem(old, encoded({ ...v3, revision: 99, coins: 900 }));
  box.setItem(b, box.getItem(b)!.slice(0, -1));
  const restored = createMeta(box);
  expect(restored.save).toEqual(first);
  expect(restored.importText(restored.exportText())).toBe(true);
  expect(restored.save).toMatchObject({ revision: 2, coins: 67, seen: ['🚀 ⚙ é'] });
  expect(fromText(restored.exportText())).toEqual(restored.save);
  expect(loadSave(box)).toEqual(restored.save);
});

it.each([a, b])('keeps a reset after damage to %s and resumes normal rotation', key => {
  const box = memory(), meta = createMeta(box);
  meta.importText(toText({ ...newSave(), coins: 500, paid: [42], settings: { ...newSave().settings, speed: 2 } }));
  if (key === b) meta.act({ kind: 'seen', id: 'old' });
  meta.act({ kind: 'reset' });
  const reset = meta.save;
  box.setItem(key, 'truncated');
  const fresh = createMeta(box);
  expect(fresh.save).toEqual(reset);
  expect(fresh.save).toMatchObject({ generation: 1, coins: 0, paid: [], settings: { speed: 2 } });
  fresh.act({ kind: 'seen', id: 'new' });
  fresh.act({ kind: 'seen', id: 'newer' });
  box.setItem(key, 'truncated');
  expect(loadSave(box)).toEqual({ ...reset, revision: reset.revision + 1, seen: ['new'] });
});

it('never treats damaged or unreadable current slots as permission to import an older career', () => {
  const box = memory();
  box.setItem(old, encoded({ version: 3, paths: { laser: 12 }, coins: 50 }));
  box.setItem(a, '');
  box.setItem(b, 'broken');
  expect(initialSave(box)).toEqual({ save: null, empty: false, readable: true });
  box.data.clear();
  box.setItem(b, pack({ ...newSave(), revision: 1, coins: 75 }));
  box.getItem = key => { if (key === a) throw Error('denied'); return box.data.get(key) ?? null; };
  const meta = createMeta(box);
  expect(meta.save.coins).toBe(75);
  meta.act({ kind: 'seen', id: 'waiting' });
  expect(meta.saved).toBe(false);
  expect(box.data.has(a)).toBe(false);
});

it('rejects misplaced old saves and invalid ordering metadata even with a matching checksum', () => {
  const box = memory(), good = { ...newSave(), revision: 3, coins: 75 };
  box.setItem(b, pack(good));
  for (const change of [{ version: 5 }, { revision: 8.5 }, { generation: 'oops' }, { levels: {}, bag: { 'rook-0:1': null } }]) {
    box.setItem(a, encoded({ ...newSave(), revision: 8, ...change }));
    expect(readSave(box)).toEqual({ save: good, empty: false, readable: true });
  }
});

it('keeps the committed copy when quota prevents seeding the other slot', () => {
  const box = memory(), save = { ...newSave(), revision: 1, coins: 60 };
  box.setItem = (key, value) => { if (key === a) throw Error('full'); box.data.set(key, value); };
  expect(storeSave(box, save)).toBe(true);
  expect(loadSave(box)).toEqual(save);
});

it('repairs a malformed old weapon reference without letting unknown gear inflate the migration', () => {
  const v4 = { version: 4, way: 'missile', guns: ['juno-0'], worn: { gun: { toString: null } },
    bag: { 'rook-gun:3': 1, 'ghost-gun:7': 2 } };
  const restored = unpack(encoded(v4));
  expect(restored).toMatchObject({ worn: { gun: 'rook-0:3' }, bag: { 'rook-0:3': 1, 'juno-0:1': 1 } });
  expect(clean(restored)).toEqual(restored);
  expect(clean({ ...v4, bag: { 'ghost-gun:7': 2 } })).toBeNull();
});

it('leaves both slots intact on failed reset and retires old progress if only the mirror exceeds quota', () => {
  const box = memory(), meta = createMeta(box);
  meta.importText(toText({ ...newSave(), coins: 80 }));
  const original = new Map(box.data);
  box.setItem = () => { throw Error('denied'); };
  meta.act({ kind: 'reset' });
  expect(meta.saved).toBe(false);
  expect(box.data).toEqual(original);
  box.setItem = (key, value) => {
    if (key === b && value) throw Error('full');
    box.data.set(key, value);
  };
  const again = createMeta(box);
  again.act({ kind: 'reset' });
  expect(loadSave(box)).toEqual(again.save);
  box.setItem(a, 'damaged');
  expect(loadSave(box).coins).toBe(0);
});

it('does not overwrite a concurrent edit while seeding a second copy', () => {
  const box = memory(), newer = { ...newSave(), revision: 2, coins: 90 };
  box.setItem = (key, value) => {
    box.data.set(key, value);
    if (key === b) box.data.set(a, pack(newer));
  };
  expect(storeSave(box, { ...newSave(), revision: 1 })).toBe(true);
  expect(loadSave(box)).toEqual(newer);
});

it('gets back what is still readable when both copies are damaged, and says so', () => {
  const box = memory(), meta = createMeta(box);
  expect(meta.trouble).toBeNull();
  meta.importText(toText({ ...newSave(), coins: 500, runs: 12, stagesWon: [1, 2], bag: { 'rook-0:3': 2 }, worn: { ...newSave().worn, gun: 'rook-0:3' } }));
  const whole = box.data.get(a)!, one = whole.replace(/^[^.]*/, 'wrong');
  box.setItem(a, one); box.setItem(b, 'broken');
  const again = createMeta(box);
  expect(again.trouble).toBe('rescued');
  expect(again.saved).toBe(true);
  expect(again.save).toMatchObject({ coins: 500, runs: 12, stagesWon: [1, 2], bag: { 'rook-0:3': 2 } });
  expect(JSON.parse(box.data.get(DAMAGED)!)).toEqual([one, 'broken']);
  // The next start finds two whole copies and has nothing to say.
  expect(createMeta(box).trouble).toBeNull();
  // Cut off anywhere after its weapons: everything before the cut comes back.
  const cut = whole.slice(0, whole.indexOf('"crates"') + 14);
  box.setItem(a, cut); box.setItem(b, cut.slice(0, 60));
  const half = createMeta(box);
  expect(half.trouble).toBe('rescued');
  expect(half.save).toMatchObject({ coins: 500, stagesWon: [1, 2], bag: { 'rook-0:3': 2 }, worn: { gun: 'rook-0:3' } });
});

it('starts anew only after it has kept a text nobody can read', () => {
  const box = memory();
  box.setItem(a, 'broken'); box.setItem(b, '{"version":6,"coins":9');
  const meta = createMeta(box);
  expect(meta.trouble).toBe('kept');
  expect(meta.save.coins).toBe(0);
  meta.act({ kind: 'seen', id: 'x' });
  expect(JSON.parse(box.data.get(DAMAGED)!)).toEqual(['broken', '{"version":6,"coins":9']);
  const full = memory();
  full.setItem(a, 'broken');
  full.setItem = () => { throw Error('full'); };
  expect(createMeta(full).trouble).toBe('lost');
});

it('does not believe a save that claims a billion chests', () => {
  const box = memory(), meta = createMeta(box);
  expect(meta.importText(toText({ ...newSave(), crates: { salvage: 1e9, prime: 1e9, star: 1e9 } }))).toBe(true);
  expect(meta.save.crates).toEqual({ salvage: CRATES_KEPT, prime: CRATES_KEPT, star: CRATES_KEPT });
});

it('prefers a whole copy to a newer piece, and forgets no paid run', () => {
  const box = memory(), save = { ...newSave(), revision: 100, coins: 70, bag: { 'rook-0:3': 4 }, worn: { ...newSave().worn, gun: 'rook-0:3' }, paid: [5] } as Save;
  const newer = pack({ ...save, revision: 101, coins: 90 });
  box.setItem(b, newer.slice(0, newer.indexOf('"bag"')));
  box.setItem(a, pack(save).replace(/^[^.]*/, 'wrong'));
  expect(createMeta(box).save).toMatchObject({ coins: 70, bag: { 'rook-0:3': 4 }, paid: [5] });
  box.setItem(b, pack({ ...save, revision: 101, paid: [6, 5] }).replace(/^[^.]*/, 'wrong'));
  box.setItem(a, pack({ ...save, paid: [5, 4] }).replace(/^[^.]*/, 'wrong'));
  expect(createMeta(box).save.paid).toEqual([6, 5, 4]);
});
