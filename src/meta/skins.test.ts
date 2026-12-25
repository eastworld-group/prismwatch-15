import { expect, it } from 'vitest';
import { SLOTS, type ItemKey, type Save } from '../contracts';
import { STAGES, lessonOf } from '../data';
import { apply } from './actions';
import { outfit, power, runConfig, wornSets } from './config';
import { clean, fromText, newSave, toText } from './save';

function equipped(): Save {
  const s = newSave();
  const worn = { ...s.worn }, bag: Partial<Record<ItemKey, number>> = {};
  for (const slot of SLOTS) {
    if (slot === 'gun') { worn.gun = 'hive-0:6'; bag[worn.gun] = 1; continue; }
    const item = `hive-${slot}:4` as const;
    worn[slot] = item;
    bag[item] = 1;
    bag[`juno-${slot}:5`] = 1;
  }
  return { ...s, guns: ['hive-0'], runs: 90, stagesWon: STAGES.slice(0, 22).map(stage => stage.id), form: 6, worn, bag };
}

it('mixes all five skins without changing the build, gun, set bonuses or damage', () => {
  const s = equipped(), options = { stage: 23, seed: 98, endless: false };
  let next = s;
  for (const slot of SLOTS) {
    if (slot === 'gun') continue;
    next = apply(next, { kind: 'skin', slot, item: `juno-${slot}:5` })!;
    expect(outfit(next).skins?.[slot]).toEqual({ set: 'juno', tier: 5 });
  }
  expect(s.skins).toBeUndefined();
  expect(wornSets(next)).toEqual(wornSets(s));
  expect(power(next)).toBe(power(s));
  expect(runConfig(next, options)).toEqual(runConfig(s, options));
  expect(outfit(next).skins?.gun).toEqual(outfit(s).items.gun);
  expect(fromText(toText(next))?.skins).toEqual(next.skins);
  expect(apply(next, { kind: 'clear-skins' })?.skins).toBeUndefined();
});

it('rejects borrowed, wrong-slot and gun looks, including on import', () => {
  const s = equipped();
  expect(apply(s, { kind: 'skin', slot: 'helmet', item: 'rook-helmet:5' })).toBeNull();
  expect(apply(s, { kind: 'skin', slot: 'helmet', item: 'juno-core:5' })).toBeNull();
  expect(apply(s, { kind: 'skin', slot: 'gun', item: 'hive-0:6' })).toBeNull();
  expect(clean({ ...s, skins: { gun: 'hive-0:6', armour: 'juno-core:5', pack: 'rook-pack:5' } })?.skins).toBeUndefined();
});

it('removes the corresponding override when gear leaves the slot or bag', () => {
  const s = apply(equipped(), { kind: 'skin', slot: 'helmet', item: 'juno-helmet:5' })!;
  const off = apply(s, { kind: 'wear', slot: 'helmet', item: null })!;
  expect(off.skins).toBeUndefined();
  expect(apply(off, { kind: 'skin', slot: 'helmet', item: 'juno-helmet:5' })).toBeNull();
  const sold = apply(s, { kind: 'sell', item: 'juno-helmet:5', count: 1 })!;
  expect(sold.skins).toBeUndefined();
  expect(s.skins?.helmet).toBe('juno-helmet:5');
});

it('keeps the double-twist stages on the same retry curve as their neighbours', () => {
  for (const stage of [21, 22, 23, 24]) {
    expect(lessonOf(0, stage)).toBe(0);
    expect(lessonOf(1, stage)).toBe(lessonOf(1, 20));
    expect(lessonOf(2, stage)).toBeCloseTo(0.12);
    expect(lessonOf(3, stage)).toBeCloseTo(0.32);
    expect(lessonOf(20, stage)).toBe(lessonOf(20, 25));
  }
});
