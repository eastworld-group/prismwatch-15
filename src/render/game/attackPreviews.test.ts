import { afterEach, expect, it, vi } from 'vitest';
import type { RenderFrame } from '../../contracts/view';
import { BOUNCE, QUEEN } from './shots';

// Run the capture page on its real clock, with a stand-in for the browser and Phaser.
vi.mock('./index', () => ({
  setViewSettings: vi.fn(),
  createGameView: () => ({ reset: vi.fn(), prepare: async () => {} }),
}));
afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

async function preview(query: string) {
  const added: { hidden: boolean; append: ReturnType<typeof vi.fn>; setAttribute: ReturnType<typeof vi.fn> }[] = [];
  const stage = { style: {}, append: (el: typeof added[number]) => added.push(el) };
  const page = {} as { dev: { view: { onFrame: (seconds: number) => RenderFrame } } };
  vi.stubGlobal('location', { search: '?hide=1&scene=' + query });
  vi.stubGlobal('window', page);
  vi.stubGlobal('document', {
    querySelector: () => stage, documentElement: { dataset: {} },
    createElement: () => ({ querySelectorAll: () => [], append: vi.fn(), setAttribute: vi.fn(), style: {} }),
  });
  await import('./dev');
  const advance = (ticks: number) => {
    for (let i = 1; i < ticks; i++) page.dev.view.onFrame(1 / 60);
    return page.dev.view.onFrame(1 / 60);
  };
  return { advance, added };
}

it('stages staggered, individually aimed launches followed by a queen splash', async () => {
  const { advance } = await preview('swarm&count=12');
  const { projectiles: p } = advance(1).state;
  expect(p.count).toBe(1);
  advance(33);
  expect(p.count).toBe(12);
  expect(new Set(p.target.slice(0, p.count)).size).toBe(12);
  expect(p.kind[11]).toBe(QUEEN);
  expect(advance(76).events.some(e => e.kind === 'splash')).toBe(true);
  expect(p.count).toBe(0);
});

it('stages a bounce at the start of each new leg', async () => {
  const { advance } = await preview('ricochet');
  const frame = advance(19);
  expect(frame.state.projectiles.kind[0]).toBe(BOUNCE);
  expect(frame.events.some(e => e.kind === 'bounce')).toBe(true);
  expect(advance(72).state.projectiles.count).toBe(0);
});

it('shows the selected boost meter only from catch to expiry', async () => {
  const { advance, added } = await preview('boost&boost=rain'), pill = added[0]!;
  expect(advance(1).events).toContainEqual(expect.objectContaining({ kind: 'boost', on: false }));
  expect(pill.hidden).toBe(true);
  expect(advance(60).events).toContainEqual(expect.objectContaining({ kind: 'boost', boost: 'rain', on: true }));
  expect(pill.hidden).toBe(false);
  expect(pill.setAttribute).toHaveBeenCalledWith('aria-label', 'MISSILE RAIN');
  advance(105);
  expect(pill.setAttribute).toHaveBeenLastCalledWith('aria-valuenow', '50');
  advance(105);
  expect(pill.hidden).toBe(true);
});

it('shows all nine tiers of boulders, blades, saws and rockets from gear', async () => {
  const { advance } = await preview('sizes');
  const p = advance(1).state.projectiles;
  expect(p.count).toBe(36);
  const widths = (p as typeof p & { previewWidth: Float32Array }).previewWidth;
  expect([0, 6, 9, 24, 27, 33].map(i => Math.round(widths[i]!))).toEqual([44, 120, 37, 110, 54, 130]);
});

it('uses real build steps and the requested finish for low and high tier play previews', async () => {
  const { advance } = await preview('play&gun=rook-1&tier=2');
  const { config } = advance(1).state;
  expect(config).toMatchObject({ robot: 'rook', gunBuild: 1, gunTier: 2, revision25: true });
  expect(config.loadout[0]).toBe('siege-rocket');
  expect(config.effects.length).toBeGreaterThan(0);
});

it('previews both weapons in a Mythic special', async () => {
  const { advance } = await preview('play&gun=isla-2&tier=Mythic');
  expect(advance(120).state.config).toMatchObject({
    robot: 'isla', gunBuild: 2, gunTier: 9, loadout: ['lance-laser', 'cryo-beam'],
  });
});

it('lays out all nine finishes in order on one comparison page', async () => {
  const { added } = await preview('ladder&gun=bram-1');
  expect(added.map(tile => tile.append.mock.calls[0]![1].textContent))
    .toEqual(['D', 'C', 'B', 'A', 'S', 'SS', 'SSS', 'Legendary', 'Mythic']);
  for (const tile of added) expect(tile.append.mock.calls[0]![0].append).toHaveBeenCalledTimes(3);
});
