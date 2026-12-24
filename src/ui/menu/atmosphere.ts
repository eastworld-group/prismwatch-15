import type { World } from '../../art/pixel/types';
import { animate } from './motion';

// Coordinates in the 220 x 391 reduction of each painting, measured from
// the top left. The canvas follows the painting through every crop.
type Point = [number, number];
const lamps: Point[][] = [
  [[18, 249], [178, 252], [64, 291], [153, 292]],
  [[47, 193], [28, 286], [159, 263], [187, 265]],
  [[28, 260], [181, 237], [201, 259]],
  [[24, 318], [198, 318]], [[23, 318], [198, 318]],
  [[31, 304], [190, 304]], [[23, 319], [197, 319], [58, 253]],
  [[31, 300], [190, 300]], [[37, 193], [86, 224]], [[31, 302], [190, 302]],
];
const chimneys: Point[][] = [[[48, 199], [88, 194], [148, 190]], [[157, 216], [185, 193]]];

export function atmosphere(sky: HTMLElement, world: World): void {
  const canvas = document.createElement('canvas'), c = canvas.getContext('2d');
  if (!c) return;
  const index = parseInt(world.image, 10) - 1;
  const light = '#' + world.light.toString(16).padStart(6, '0');
  canvas.width = 440; canvas.height = 782;
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
  sky.append(canvas);
  c.scale(2, 2);
  // Reuse the same soft spot for haze, lights and water.
  const spot = document.createElement('canvas'), brush = spot.getContext('2d')!;
  spot.width = spot.height = 64;
  const g = brush.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, light); g.addColorStop(.35, light + '77'); g.addColorStop(1, light + '00');
  brush.fillStyle = g; brush.fillRect(0, 0, 64, 64);
  function glow(x: number, y: number, w: number, h: number, alpha: number) {
    c!.globalAlpha = alpha;
    c!.drawImage(spot, x - w, y - h, 2 * w, 2 * h);
  }
  const clear = () => c.clearRect(0, 0, 220, 391);
  animate(canvas, clear, t => {
    clear();
    if (!sky.classList.contains('pm-world')) return;
    (lamps[index] ?? []).forEach(([x, y], i) => {
      const flicker = .5 + .16 * Math.sin(t * 4 + i) + .1 * Math.sin(t * 9.7 + i * 3);
      glow(x, y, 15, 17, flicker);
      glow(x, y, 3, 4, flicker);
    });
    (chimneys[index] ?? []).forEach(([x, y], i) => {
      for (let j = 0; j < 5; j++) {
        const age = (t / 8 + j / 5 + .31 * i) % 1;
        glow(x + age * 27 + Math.sin(age * 10), y - age * 29, 4 + age * 12, 5 + age * 7, .16 * Math.sin(age * Math.PI));
      }
    });
    if (index === 0 || index === 8) for (let i = 0; i < 18; i++) {
      const u = (t / 6 + i * .39) % 1;
      const x = index === 0 ? 108 + Math.sin(i * 19) * (8 + u * 22) : 113 + 38 * Math.sin(4 * u) + 9 * Math.cos(i);
      glow(x, 295 + 35 * u, 3 + u * 6, .8, .58 * Math.sin(Math.PI * u));
    }
    if (index === 0) for (const x of [58, 91, 152]) glow(x, 347 + Math.sin(x), 12, 1, .26 + .19 * Math.sin(t * 2 + x));
    const star = world.motes === 'star';
    for (let i = 0; i < 26; i++) {
      const age = (t / 14 + i * .383) % 1, r = 1 + i % 3 * .35;
      const x = 16 + i * 71 % 186 + (star ? 0 : 17 * age);
      const y = 162 + i * 43 % 170 - age * (star ? 0 : world.motes === 'ember' ? 49 : 20);
      glow(x, y, r, r, (.56 + .28 * Math.sin(t * 2 + i)) * Math.sin(age * Math.PI));
    }
  });
}
