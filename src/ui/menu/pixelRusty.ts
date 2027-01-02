import type { Outfit } from '../../contracts/view';
import { drawing, poses, ROCKET_SHEET, ROCKET_START } from '../../art/pixel/rocketStart';
import { accentsFor, dressRocket, needsRocketSuit, tailor } from '../../art/pixel/wardrobe';
import { SCARF, knotOf } from '../../art/pixel/scarf';
import { animate } from './motion';
import { idle } from './idle';
import { picture, sheetFile } from '../../art/pixel/files';
import { SPRITES } from '../../art/pixel/manifest';
import { opal, OPAL_LIGHT, pieces, POSES, REST, trail, type Move, type Piece } from '../../art/pixel/pose';
import type { PixelSprite } from '../../art/pixel/types';
import { h } from '../game/dom';

/** Where his soles are in the box, and how much of it he may fill. */
const FLOOR = 0.95, FILL = 0.93;
/** On Home he leaves air around himself. His pixels stay whole, so the real step is the nearest one to this. */
const AT_HOME = 0.85;
/** Room around him for jumps and the scarf, in sprite pixels of the battle. */
const OVER = 16, BESIDE = 8;

interface Doll {
  readonly el: HTMLElement; readonly canvas: HTMLCanvasElement; readonly name: string; readonly shimmers: boolean;
  readonly lights: Map<PixelSprite, ReturnType<typeof accentsFor>>;
  readonly suits: Map<PixelSprite, HTMLCanvasElement>;
  readonly sheets: Map<string, CanvasImageSource>; readonly parts: Piece[];
  home: boolean; time: number; tap: number; look: PixelSprite | null; size: number; cell: number; x: number; y: number;
}
const all = new WeakMap<Element, Doll>();

export function greet(robot: HTMLElement): boolean {
  const d = robot.firstElementChild && all.get(robot.firstElementChild);
  if (!d || matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  if (d.time - d.tap < .9) return true;
  d.tap = d.time;
  paint(d, d.time, false);
  return true;
}

/** Chooses the finer or the coarser drawing and how many screen pixels one of its pixels gets: always a whole number. */
function fit(d: Doll, still: boolean): void {
  const wide = d.el.clientWidth, tall = d.el.clientHeight, dpr = window.devicePixelRatio || 1;
  if (!wide || !tall) return;
  const room = d.home ? d.el.closest<HTMLElement>('.pm-hero')?.clientWidth ?? wide : wide;
  let best = 0;
  for (const [name, size] of [[`${d.name}@menu`, 2], [d.name, 1]] as const) {
    if (d.name === ROCKET_START && size === 2) continue;
    const look = SPRITES[name];
    if (!look) continue;
    const [, , w, high] = look.box as [number, number, number, number], px = look.pivot[0]!, tail = look.scarf;
    const top = tail ? Math.max(high, high - tail.at[1]!) : high, side = Math.max(px, w - px, tail ? (knotOf(look, size).x - px) * tail.side + (size === 1 ? 37 : 66) : 0);
    const most = Math.min(Math.floor((tall * dpr * FILL) / top), Math.floor((room * dpr) / 2 / (side + (d.home ? 4 * size : 0))));
    const cell = d.home ? Math.max(Math.min(1, most), Math.round(most * AT_HOME)) : most;
    // The finer one wins as soon as its pixels are at least two screen pixels wide.
    if (cell < 1 || cell * top < best * 1.25) continue;
    d.look = look; d.size = size; d.cell = cell; best = cell * top;
    if (cell > 1) break;
  }
  if (!d.look) return;
  const { canvas, cell } = d, box = d.el.getBoundingClientRect(), { style } = canvas;
  const over = OVER * d.size, beside = BESIDE * d.size + Math.ceil((room - wide) * dpr / (2 * cell));
  canvas.width = Math.ceil((wide * dpr) / cell) + 2 * beside; canvas.height = Math.ceil((tall * dpr) / cell) + over;
  style.width = `${(canvas.width * cell) / dpr}px`; style.height = `${(canvas.height * cell) / dpr}px`;
  // Onto a whole screen pixel, or its rows come out unequal.
  style.left = `${(Math.round(box.left * dpr) - box.left * dpr - beside * cell) / dpr}px`; style.top = `${(Math.round(box.top * dpr) - box.top * dpr - over * cell) / dpr}px`;
  d.x = Math.round((wide * dpr) / cell / 2) + beside; d.y = Math.round((tall * dpr * FLOOR) / cell) + over;
  paint(d, still ? 0 : d.time, still);
}

const move: Move = { ...REST };
let shown: Doll, pen: CanvasRenderingContext2D;
const dot = (x: number, y: number, w: number, tall: number, tint: number): void => {
  pen.fillStyle = `#${tint.toString(16).padStart(6, '0')}`;
  pen.fillRect(shown.x + Math.round(x), shown.y + Math.round(y), w, tall);
};

function paint(d: Doll, time: number, calm: boolean): void {
  const { look, canvas, el } = d, c = canvas.getContext('2d');
  if (!look || !c) return;
  move.time = time; move.calm = calm;
  move.cheer = el.classList.contains('cheer') ? 1 : 0; move.slump = el.classList.contains('slump') ? calm ? 1 : Math.min(1, time * 1.6) : 0;
  c.clearRect(0, 0, canvas.width, canvas.height);
  c.imageSmoothingEnabled = false;
  const rocket = d.sheets.get(ROCKET_SHEET);
  if (rocket) {
    const salute = move.cheer || time - d.tap < .75;
    const action = move.slump ? poses.lose : salute ? poses.win : poses.idle;
    const at = move.slump || move.cheer ? time : time - d.tap;
    const index = action === poses.idle ? Math.floor(time * 4) % 4 : Math.min(action.length - 1, Math.floor(at * 10));
    const frame = drawing(action[calm ? action.length - 1 : index]!, 1, 1);
    for (const p of frame.layers) c.drawImage(rocket, p.x, p.y, p.w, p.h, d.x + p.dx, d.y + p.dy, p.w, p.h);
    return;
  }
  shown = d; pen = c;
  const home = !move.cheer && !move.slump && !calm ? idle(look, d.size, time, d.tap) : undefined;
  if (!d.home) trail(look, move, d.size, dot);
  for (const p of pieces(look, move, d.size, d.parts, home?.pose)) {
    const suit = p.sheet === look.sheet && d.suits.get(look);
    if (suit) {
      c.drawImage(suit, p.x - look.box[0]!, p.y - look.box[1]!, p.w, p.h, d.x + p.dx, d.y + p.dy, p.w, p.h);
      continue;
    }
    const sheet = d.sheets.get(p.sheet);
    if (sheet) c.drawImage(sheet, p.x, p.y, p.w, p.h, d.x + p.dx, d.y + p.dy, p.w, p.h);
  }
  if (!calm && !home?.shine && !move.slump) d.lights.get(look)?.(d.parts[d.parts.length - 1]!, time, dot);
  if (home?.shine && look.lens) {
    const x = look.lens[0]! - look.pivot[0]! + home.pose.lean + 3 * d.size;
    const y = look.lens[1]! - look.pivot[1]! + home.pose.head - home.pose.hop;
    const r = home.shine * d.size;
    dot(x - r, y, 2 * r + 1, 1, 0xbdfaff);
    dot(x, y - r, 1, 2 * r + 1, 0xffffff);
  }
  if (!d.shimmers) return;
  // Only where he already is.
  c.globalCompositeOperation = 'source-atop';
  c.globalAlpha = OPAL_LIGHT;
  opal(0, canvas.height, calm ? 0 : time, d.size, (y, tall, light) => { c.fillStyle = `#${light.toString(16)}`; c.fillRect(0, y, canvas.width, tall); });
  c.globalCompositeOperation = 'source-over';
  c.globalAlpha = 1;
}

/** Rusty as a sprite of true pixels in a menu. `instead` draws the older picture if this one cannot be loaded. `shimmers`: with the light of opal over him. */
export function pixelRusty(name: string, className: string, instead: () => HTMLElement, shimmers = false, gear?: Outfit['items']): HTMLElement {
  const canvas = h('canvas', ''), el = h('span', `pm-living pm-pixel ${className}`, canvas);
  el.setAttribute('aria-hidden', 'true');
  el.dataset['look'] = name;
  const doll: Doll = { el, canvas, name: gear ? ROCKET_START : name, shimmers, lights: new Map(), suits: new Map(), sheets: new Map(), parts: [], home: className === 'pm-home-rusty', tap: -10, time: 0, look: null, size: 1, cell: 1, x: 0, y: 0 };
  const wanted = new Set([name, `${name}@menu`].flatMap((n) => { const s = SPRITES[n]; return s ? [s.sheet, ...(s.scarf ? [SCARF] : [])] : []; }));
  if (gear || name === ROCKET_START) {
    wanted.clear();
    wanted.add(ROCKET_SHEET);
  }
  if (gear && (name !== ROCKET_START || needsRocketSuit(gear))) wanted.add('menu-items');
  Promise.all([...wanted].map(async (sheet) => { doll.sheets.set(sheet, await picture(sheetFile(sheet)!)); })).then(() => {
    const icons = doll.sheets.get('menu-items');
    if (gear && icons) {
      doll.sheets.set(ROCKET_SHEET, dressRocket(doll.sheets.get(ROCKET_SHEET) as HTMLImageElement, icons as HTMLImageElement, gear, name));
    }
    if (!gear && name !== ROCKET_START) for (const key of [name, `${name}@menu`]) {
      const s = SPRITES[key];
      if (!s) continue;
      doll.lights.set(s, accentsFor(s, gear));
      if (gear && icons) doll.suits.set(s, tailor(s, doll.sheets.get(s.sheet)!, icons, gear));
    }
    all.set(el, doll);
    animate(el, still => fit(doll, still), seconds => {
      if (Math.floor(seconds * POSES + 1e-6) === Math.floor(doll.time * POSES + 1e-6)) return;
      doll.time = seconds;
      paint(doll, seconds, false);
    });
    el.dataset['ready'] = 'true';
  }).catch(() => { if (el.isConnected) el.replaceWith(instead()); });
  return el;
}
