import { describe, expect, it, vi } from 'vitest';
import { ITEMS } from '../../data';
import { cellOf } from '../../ui/menu/sprite';
import { gripOf, iconOf, lookOf, opalOf, strikes, throwsIt, wishes, worldOf } from './looks';
import { SPRITES } from './manifest';
import type { PixelSprite, World } from './types';

const wears = (robot: string | null, build: number | null, tier: number) => ({ robot, build, items: { gun: tier ? { tier } : null } });
const have = (...names: string[]) => Object.fromEntries(names.map((n) => [n, SPRITES['rusty/d'] as PixelSprite]));

describe('the look of Rusty', () => {
  const best = (robot: string | null, build: number | null, tier: number) => wishes(wears(robot, build, tier))[0];

  it('shows the popgun suit only with bare hands', () => {
    expect(wishes(wears(null, null, 0))).toEqual(['d']);
    expect(wishes(wears('rook', 0, 0))).toEqual(['d']);
    for (let tier = 1; tier <= 9; tier++) expect(best('rook', 0, tier)).not.toBe('d');
  });

  it('holds the weapon he wears: plain, fine, grand', () => {
    expect([1, 3].map((tier) => best('rook', 0, tier))).toEqual(['plain-rook-rocket', 'plain-rook-rocket']);
    expect([1, 3].map((tier) => best('cosmo', 1, tier))).toEqual(['plain-cosmo-sonic', 'plain-cosmo-sonic']);
    expect([4, 6].map((tier) => best('nix', 0, tier))).toEqual(['nix', 'nix']);
    expect([4, 6].map((tier) => best('nix', 2, tier))).toEqual(['nix-doom', 'nix-doom']);
    expect([7, 8, 9].map((tier) => best('juno', 0, tier))).toEqual(['legendary-juno', 'legendary-juno', 'mythic-juno']);
    expect([7, 8, 9].map((tier) => best('juno', 1, tier))).toEqual(['legendary-juno-flame', 'legendary-juno-flame', 'legendary-juno-flame']);
  });

  it('holds the first weapon while a special one still sleeps', () => {
    expect(best('bram', 2, 3)).toBe('plain-bram-saw');
    expect(best('bram', 2, 4)).toBe('bram-stronghold');
  });

  it('never takes a suit of the great tiers, which holds some other weapon', () => {
    for (const robot of ['rook', 'juno', 'nix', 'hive', 'isla', 'bram', 'cosmo']) for (const build of [0, 1, 2]) for (let tier = 1; tier <= 9; tier++) {
      const all = wishes(wears(robot, build, tier));
      for (const suit of ['b', 'a', 's', 'ss', 'sss', 'legendary', 'mythic']) expect(all).not.toContain(suit);
    }
  });

  it('takes the nearest picture there is, and none if there is none', () => {
    expect(lookOf(wears('rook', 1, 4), have('rusty/rook', 'rusty/d'))).toBe('rusty/rook');
    expect(lookOf(wears('rook', 1, 2), have('rusty/rook', 'rusty/c'))).toBe('rusty/c');
    expect(lookOf(wears('rook', 1, 8), have('rusty/legendary-rook', 'rusty/rook-boulder'))).toBe('rusty/rook-boulder');
    expect(lookOf(wears('rook', 0, 9), have('rusty/legendary-rook', 'rusty/rook'))).toBe('rusty/legendary-rook');
    expect(lookOf(wears('rook', 1, 4), {})).toBeNull();
  });

  it('shimmers when a Mythic weapon has no picture of its own', () => {
    expect(opalOf(wears('rook', 1, 9), 'rusty/legendary-rook-boulder')).toBe(true);
    expect(opalOf(wears('rook', 0, 9), 'rusty/mythic-rook')).toBe(false);
    expect(opalOf(wears('rook', 1, 8), 'rusty/legendary-rook-boulder')).toBe(false);
    expect(opalOf(wears('rook', 1, 9), null)).toBe(false);
  });

  it('keeps the throws, swings and hanging weapons of all 65 original paintings', () => {
    const original = `
      c d
      rook rook-boulder rook-volcano legendary-rook legendary-rook-boulder legendary-rook-volcano mythic-rook plain-rook-rocket plain-rook-boulder
      juno juno-flame juno-comet legendary-juno legendary-juno-flame legendary-juno-comet mythic-juno plain-juno-laser plain-juno-flame
      nix nix-void nix-doom legendary-nix legendary-nix-void legendary-nix-doom mythic-nix plain-nix-blade plain-nix-void
      hive hive-lightning hive-storm legendary-hive legendary-hive-lightning legendary-hive-storm mythic-hive plain-hive-swarm plain-hive-lightning
      isla isla-frost isla-aurora legendary-isla legendary-isla-frost legendary-isla-aurora mythic-isla plain-isla-prism plain-isla-frost
      bram bram-hammer bram-stronghold legendary-bram legendary-bram-hammer legendary-bram-stronghold mythic-bram plain-bram-saw plain-bram-hammer
      cosmo cosmo-sonic cosmo-bigbang legendary-cosmo legendary-cosmo-sonic legendary-cosmo-bigbang mythic-cosmo plain-cosmo-ray plain-cosmo-sonic
    `.trim().split(/\s+/);
    const thrown = ['rook-boulder', 'legendary-rook-boulder', 'plain-rook-boulder', 'nix', 'legendary-nix',
      'mythic-nix', 'plain-nix-blade', 'bram', 'legendary-bram', 'mythic-bram', 'plain-bram-saw'];
    const swung = ['bram-hammer', 'legendary-bram-hammer', 'plain-bram-hammer'];
    const widths: Record<string, number> = {
      bram: 26, 'legendary-bram': 28, 'mythic-bram': 28, 'plain-bram-saw': 22,
      'bram-hammer': 36, 'bram-hammer!': 34, 'plain-bram-hammer': 27, 'plain-bram-hammer!': 25,
      'legendary-bram-hammer': 35, 'legendary-bram-hammer!': 35,
      isla: 14, 'legendary-isla': 14, 'mythic-isla': 14, 'plain-isla-prism': 17,
    };
    const wanted = new Set<string>();
    for (const robot of ['rook', 'juno', 'nix', 'hive', 'isla', 'bram', 'cosmo']) for (const build of [0, 1, 2]) {
      for (let tier = 1; tier <= 9; tier++) for (const name of wishes(wears(robot, build, tier))) wanted.add(name);
    }
    expect(wanted.size).toBe(65);
    expect(wanted).toEqual(new Set(original));
    for (const name of original) {
      const key = `rusty/${name}`;
      expect(SPRITES[key], name).toBeDefined();
      expect(throwsIt(key), name).toBe(thrown.includes(name));
      expect(strikes(key), name).toBe(swung.includes(name));
      for (const state of ['', '!', '^', '^!', '@menu']) {
        const picture = SPRITES[key + state];
        if (picture || widths[name + state]) expect(gripOf(picture!), key + state).toBe(widths[name + state] ?? 0);
      }
    }
  });

  it('takes new names, actions and widths from a rebuilt manifest, including false and zero', async () => {
    const base = SPRITES['rusty/bram']!;
    const pictures = {
      'rusty/test-disc': { ...base, throws: true, strikes: false, grip: 13 },
      'rusty/bram': { ...base, throws: false, strikes: true, grip: 0 },
      'rusty/bram-hammer': { ...base, strikes: false },
    };
    vi.resetModules();
    vi.doMock('./manifest', () => ({ SPRITES: pictures, WORLDS: {}, WEAPONS: { test: { 0: 'bell', 3: 'disc' } } }));
    try {
      const kit = await import('./looks');
      expect(kit.wishes(wears('test', 0, 1))[0]).toBe('plain-test-bell');
      expect(kit.lookOf(wears('test', 3, 5))).toBe('rusty/test-disc');
      expect(kit.iconOf('test-3', 5, have('icon/weapon-disc'))).toBe('icon/weapon-disc');
      expect(kit.throwsIt('rusty/test-disc')).toBe(true);
      expect(kit.gripOf(pictures['rusty/test-disc'])).toBe(13);
      expect(kit.throwsIt('rusty/bram')).toBe(false);
      expect(kit.strikes('rusty/bram')).toBe(true);
      expect(kit.strikes('rusty/bram-hammer')).toBe(false);
      expect(kit.gripOf(pictures['rusty/bram'])).toBe(0);
    } finally {
      vi.doUnmock('./manifest');
      vi.resetModules();
    }
  });
});

describe('item icons', () => {
  it('has a picture for every item in every tier', () => {
    expect(ITEMS.length).toBeGreaterThan(30);
    for (const { kind } of ITEMS) for (let tier = 1; tier <= 9; tier++) expect(iconOf(kind, tier), `${kind} ${tier}`).not.toBeNull();
  });
  it('looks worn, fine or grand, and falls back to the fine one', () => {
    const all = have('icon-plain/weapon-boulder', 'icon/weapon-boulder', 'icon-grand/weapon-boulder');
    expect([3, 4, 6, 7].map((tier) => iconOf('rook-1', tier, all))).toEqual(['icon-plain/weapon-boulder', 'icon/weapon-boulder', 'icon/weapon-boulder', 'icon-grand/weapon-boulder']);
    expect(iconOf('rook-1', 9, have('icon/weapon-boulder'))).toBe('icon/weapon-boulder');
    expect(iconOf('rook-core', 2, have('icon-plain/rook-core'))).toBe('icon-plain/rook-core');
  });
});

describe('worlds', () => {
  const ten = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i + 1, { image: String(i + 1) } as World]));
  it('changes after every fifth stage', () => {
    expect([1, 5, 6, 10, 11, 25, 26, 45, 46, 50].map((stage) => worldOf(stage, ten)?.image)).toEqual(['1', '1', '2', '2', '3', '5', '6', '9', '10', '10']);
  });
  it('shows the nearest one while a picture is missing', () => {
    const { 1: first, 4: fourth } = ten;
    expect(worldOf(14, { 1: first!, 4: fourth! })?.image).toBe('1');
    expect(worldOf(70, ten)?.image).toBe('10');
    expect(worldOf(1, {})).toBeNull();
  });
});

it('gives every pixel of a menu picture a whole number of screen pixels', () => {
  expect(cellOf(60, 60, 47, 47, 3)).toBe(3);
  expect(cellOf(60, 60, 47, 47, 2)).toBe(2);
  expect(cellOf(47 * 2 / 3 - 0.5, 60, 47, 47, 3)).toBe(2);
  expect(cellOf(10, 10, 47, 47, 1)).toBeLessThan(1);
});
