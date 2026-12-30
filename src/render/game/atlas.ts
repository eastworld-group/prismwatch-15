import { registerCanvas } from '../artTextures';
import type Phaser from 'phaser';
import { box, disc, eye, gear, poly, radial, stroke, trace, white, whole, type Ctx, type Pts, type Spec } from './canvas';
import { bossSpecs, type BossPic } from './drawBosses';
import { enemySpecs, type EnemyPic } from './drawEnemies';
import { machineParts } from './drawMachines';
import { ORIGINALS, WORLDS } from './enemyWorlds';
import type { LookName } from './skies';
import type { BossId, SkyBossId } from '../../contracts/ids';
import { FOUNDRY } from './foundry';
import { SLOT } from './foundry/kit';
import type { Pic } from './paint';
import { isLate, latePics } from './rigs';
import { drawnAs } from './standIns';

const PAD = 3;
export const SMALL_FONT = 18;
const FONT = '"SF Pro Rounded", ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif';
/** What boss names, warnings and shouts may be written with. */
export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-!.';

// The rockets: a slim steel dart: a long sharp point, swept fins and one bright band. Never a round tip on a fat tube.
function rocketShape(c: Ctx, tint: string, dark: string): void {
  const hull = whole([[0, -16], [-1.8, -10], [-3, -4], [-3, 3], [-9, 11], [-9, 15], [-3, 11.5], [-2.2, 14], [0, 14]]);
  c.lineJoin = 'round'; trace(c, hull); c.lineWidth = 2.2; c.strokeStyle = '#161320'; c.stroke();
  c.fillStyle = '#46586a'; c.fill(); c.clip();
  // Fins, lit from the right.
  poly(c, [[-3, 3], [-9, 11], [-9, 15], [-3, 11.5]], 1, dark); poly(c, [[3, 3], [9, 11], [9, 15], [3, 11.5]], 1, tint);
  poly(c, [[0, -16], [3, -4], [3, 14], [0, 14]], 1, '#9fb4c0'); poly(c, [[1.4, -8], [2.4, -3], [2.4, 10], [1.4, 10]], 1, '#e4f0f2');
  // The point carries the colour of the weapon.
  poly(c, [[0, -16], [-2.6, -6], [0, -4.5]], 1, dark); poly(c, [[0, -16], [2.6, -6], [0, -4.5]], 1, tint);
  box(c, -3, 1, 6, 2.2, tint); box(c, -2.2, 12, 4.4, 2, '#ffe28c');
}

// The big one: a pointed bomb with a round belly, brass bands and four broad fins.
function warheadShape(c: Ctx): void {
  const hull = whole([[0, -31], [-2.5, -24], [-7, -16], [-12, -6], [-13, 3], [-10, 12], [-6, 18], [-17, 23], [-19, 30], [-8, 27], [-4, 30], [0, 30]]);
  c.lineJoin = 'round'; trace(c, hull); c.lineWidth = 3.4; c.strokeStyle = '#161018'; c.stroke();
  c.fillStyle = '#4b5a69'; c.fill(); c.clip();
  poly(c, [[-4, -31], [14, -31], [14, 19], [-3, 19]], 1, '#8fa5b3'); poly(c, [[3, -20], [9, -10], [10, 3], [6, 14], [3, 14]], 1, '#e6f1f3');
  poly(c, [[-14, -32], [14, -32], [14, -13], [-14, -13]], 1, '#c23a20'); poly(c, [[0, -32], [14, -32], [14, -13], [2, -13]], 1, '#f7673a'); poly(c, [[1.6, -25], [5, -17], [5, -14], [2.4, -14]], 1, '#ffc09a');
  for (const side of [-1, 1]) { poly(c, [[3 * side, 15], [19 * side, 21], [20 * side, 31], [3 * side, 26]], 1, side < 0 ? '#8c2f1e' : '#e2572f'); poly(c, [[14 * side, 20], [19 * side, 22], [20 * side, 31], [14 * side, 28.6]], 1, '#f2b04a'); }
  for (const y of [-13, 9]) { box(c, -14, y, 28, 3.8, '#8a4e1e'); box(c, -4, y, 18, 3.8, '#e9a53c'); box(c, 3, y, 5, 3.8, '#ffe39a'); for (const x of [-9, 8.4]) box(c, x, y + 1.1, 1.6, 1.6, '#4a2a12'); }
  c.beginPath(); c.arc(0, -1.5, 4.6, 0, 7); c.fillStyle = '#2a1512'; c.fill(); c.beginPath(); c.arc(0, -1.5, 2.9, 0, 7); c.fillStyle = '#ffcf5b'; c.fill();
  box(c, -4, 26, 8, 4, '#ffe28c');
}

// The small missiles: squat enamel nose, cream casing, brass fins and a dark nozzle.
function missileShape(c: Ctx, nose: string, trim: string): void {
  const hull = whole([[0, -14], [-4, -12], [-7, -7], [-7, 5], [-10, 10], [-10, 13], [-5, 11], [-4, 14], [0, 14]]);
  c.lineJoin = 'round'; trace(c, hull); c.lineWidth = 2.6; c.strokeStyle = '#211219'; c.stroke();
  c.fillStyle = '#5e3722'; c.fill(); c.clip();
  for (const side of [-1, 1]) poly(c, [[5 * side, 2], [10 * side, 9], [10 * side, 13], [5 * side, 10]], 1, '#f4ad43');
  box(c, -7, -8, 14, 16, '#c8a570'); box(c, -4, -8, 11, 16, '#fff1cd');
  box(c, -7, -14, 14, 9, trim); box(c, -4, -14, 11, 9, nose);
  box(c, -7, -6, 14, 2, '#8d4e21'); box(c, -3, -6, 10, 1.5, '#ffcf5b');
  box(c, -7, 5, 14, 4, '#9e5a25'); box(c, -4, 5, 10, 2, '#ffc550');
  box(c, -4, 11, 8, 2, '#ffe28c'); box(c, 2, -3, 3, 7, '#fffef4');
  stroke(c, [[1, -12], [3.5, -9]], 2, '#fff9dc');
}

export type PicName =
  | 'engineCar' | 'lampCar' | 'musicNote' | 'solid' | 'soft' | 'waveFront' | 'glow' | 'flare' | 'spark' | 'ring' | 'shock' | 'chunk' | 'smoke' | 'edge' | 'word'
  | 'capsule' | 'saw' | 'cutter' | 'voltBomb' | 'missile' | 'mini-missile' | 'rocket' | 'warhead' | 'blaze' | 'charge' | 'drone' | 'bolt' | 'slug' | 'blade' | 'boulder' | 'scar' | 'lock0' | 'lock1' | 'lock2' | 'lock3' | 'nk' | 'nm'
  | 'whirl' | 'icicle' | 'hailstone' | 'starRock' | 'planet' | 'orbit' | 'cloudbank'
  | 'flame' | 'swirl' | 'disc' | 'cell' | 'shard' | 'crystal' | 'mine' | 'frost' | 'corona' | 'shield' | 'star' | 'tick' | 'core' | 'plus' | 'bomb' | 'courier' | 'beacon'
  | EnemyPic | BossPic | `n${number}` | `b${number}` | `big:${string}` | `small:${string}`;
export type Atlas = Readonly<Record<PicName, Pic>>;
/** Distance from an enemy's centre to its lock bracket, for lock0 to lock3. */
export const LOCK_SIZE = [18, 24, 36, 53] as const;

// The tooth tips, including the outline, are 48 across.
function saw(c: Ctx, count: number): void {
  const root = 11 + count * 0.37;
  const teeth: Pts = Array.from({ length: count }, (_, i) => { const a = i * Math.PI * 2 / count; return [[Math.cos(a) * 23, Math.sin(a) * 23], [Math.cos(a + 0.55 / count) * root, Math.sin(a + 0.55 / count) * root]] as const; }).flat();
  c.lineJoin = 'round'; trace(c, teeth); c.lineWidth = 2; c.strokeStyle = '#061426'; c.stroke(); c.fillStyle = '#f2fdff'; c.fill();
  disc(c, 0, 0, 13, '#4f7da6');
  // Two bright quarters, so the spin can be seen.
  for (const a of [0, Math.PI]) { c.fillStyle = '#a9d3ea'; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 13, a, a + 1.3); c.closePath(); c.fill(); }
  c.beginPath(); c.arc(0, 0, 13, 0, 7); c.lineWidth = 1.6; c.strokeStyle = '#8fc4e6'; c.stroke();
  disc(c, 0, 0, 6.5, '#061426'); disc(c, 0, 0, 4.4, '#5ab8ff'); disc(c, 0, 0, 2.2, '#ffffff');
  if (count > 8) for (let i = 0; i < 6; i++) {
    c.rotate(Math.PI / 3);
    disc(c, 10, 0, 1.8, '#18304a'); disc(c, 10.4, 0.4, 1, '#ffd471');
  }
}

/** Dark stone with fire in its cracks, as on the cards. Never round: it has a blunt nose and broken edges. */
function meteor(c: Ctx, star: boolean): void {
  const rock: Pts = star
    ? Array.from({ length: 10 }, (_, i) => { const a = i * Math.PI / 5 - Math.PI / 2, r = i % 2 ? 27 : i % 4 ? 50 : 46; return [Math.cos(a) * r, Math.sin(a) * r] as const; })
    : [[-14, -46], [12, -39], [21, -26], [43, -21], [38, 3], [48, 19], [22, 29], [13, 46], [-12, 34], [-37, 38], [-35, 13], [-49, -5], [-30, -23]];
  c.lineJoin = 'round'; trace(c, rock); c.lineWidth = 5; c.strokeStyle = '#1a0a10'; c.stroke(); c.fillStyle = '#4a2f38'; c.fill();
  c.save(); trace(c, rock); c.clip();
  poly(c, [[-50, -50], [22, -50], [4, -12], [-20, 2], [-50, 8]], 1, '#8a6460'); poly(c, [[-30, -50], [10, -50], [-4, -24], [-34, -16]], 1, '#c39a86');
  poly(c, [[50, 0], [50, 50], [-30, 50], [2, 20], [26, 8]], 1, '#2c1a24');
  c.lineCap = 'round';
  for (const [w, tint] of [[10, '#c22a0c'], [6, '#ff7a1e'], [2.6, '#ffe58a']] as const) {
    stroke(c, [[-42, 20], [-20, 6], [-6, 12], [8, -6], [26, -4], [44, -16]], w, tint);
    stroke(c, [[-6, 12], [0, 28], [-6, 44]], w, tint); stroke(c, [[8, -6], [2, -24], [10, -42]], w * 0.8, tint);
  }
  c.restore();
}

function shotShapes(): Spec<PicName>[] {
  return [
    // Light on its way into a black hole: five smooth arms that thin out towards the rim.
    { name: 'whirl', w: 200, h: 200, draw: (c) => {
      const light = c.createRadialGradient(0, 0, 0, 0, 0, 96);
      for (const [at, a] of [[0, 0.1], [0.2, 0.95], [0.45, 0.6], [0.75, 0.24], [1, 0]] as const) light.addColorStop(at, white(a));
      c.fillStyle = light;
      for (const thick of [1, 0.62, 0.3]) for (let arm = 0; arm < 5; arm++) {
        const edge = (side: number): Pts => Array.from({ length: 41 }, (_, i) => {
          const f = i / 40, r = 16 + 80 * f, a = arm * 1.2566 + 3.1 * Math.sqrt(f) + side * thick * 0.5 * (1 - f) * (0.35 + 0.65 * (1 - f));
          return [Math.cos(a) * r, Math.sin(a) * r] as const;
        });
        trace(c, [...edge(1), ...[...edge(-1)].reverse()]); c.globalAlpha = 0.55; c.fill();
      }
      c.globalAlpha = 1;
    } },
    // A spear of ice: one bright edge, one deep one. It points up.
    { name: 'icicle', w: 26, h: 66, draw: (c) => {
      const spear: Pts = [[0, -31], [8, -8], [6, 12], [0, 30], [-6, 12], [-8, -8]];
      c.lineJoin = 'round'; trace(c, spear); c.lineWidth = 3; c.strokeStyle = '#0c4d8f'; c.stroke(); c.fillStyle = '#4db4f5'; c.fill();
      poly(c, [[0, -31], [-8, -8], [-6, 12], [-1, 4]], 1, '#d9f6ff'); poly(c, [[0, -31], [8, -8], [1, -4]], 1, '#9fdcff');
      poly(c, [[1, -4], [8, -8], [6, 12], [0, 30], [-1, 4]], 1, '#2f8fe0'); stroke(c, [[-1, -26], [-1, 6]], 1.5, '#ffffff');
    } },
    { name: 'hailstone', w: 34, h: 34, draw: (c) => {
      const stone: Pts = [[-4, -14], [8, -13], [15, -3], [11, 10], [0, 15], [-12, 10], [-14, -5]];
      c.lineJoin = 'round'; trace(c, stone); c.lineWidth = 2.6; c.strokeStyle = '#0c4d8f'; c.stroke(); c.fillStyle = '#a9e2ff'; c.fill();
      poly(c, [[-4, -14], [8, -13], [2, -3], [-7, 0], [-14, -5]], 1, '#ffffff'); poly(c, [[2, -3], [15, -3], [11, 10], [0, 15], [-1, 5]], 1, '#4aa7ec');
    } },
    { name: 'planet', w: 44, h: 44, draw: (c) => {
      disc(c, 0, 0, 20, '#20262e');
      c.save(); c.beginPath(); c.arc(0, 0, 18, 0, 7); c.clip();
      box(c, -20, -20, 40, 40, '#b4bcc4'); disc(c, 8, 9, 20, '#76808c'); disc(c, -5, -6, 13, '#e8eef2');
      for (const [y, h, tint] of [[-9, 3, '#ffffff'], [-1, 4, '#d0d8de'], [8, 3, '#626c78']] as const) box(c, -20, y, 40, h, tint);
      disc(c, -7, -8, 4.5, '#ffffff'); c.restore();
    } },
    // A flat ring once it is squeezed. Its two ends glow, so a turning ring reads at once.
    { name: 'orbit', w: 160, h: 160, draw: (c) => {
      for (const [w, a] of [[13, 0.14], [7, 0.32], [2.8, 1]] as const) { c.beginPath(); c.arc(0, 0, 72, 0, 7); c.lineWidth = w; c.strokeStyle = white(a); c.stroke(); }
      c.beginPath(); c.arc(0, 0, 60, 0, 7); c.lineWidth = 2; c.strokeStyle = white(0.42); c.stroke();
    } },
    { name: 'cloudbank', w: 190, h: 96, scale: 1, draw: (c) => {
      // Many soft layers, darkest below, so that it reads as one torn cloud and not as a row of balls.
      for (let i = 0; i < 46; i++) {
        const f = i / 45, x = Math.sin(i * 2.39) * 62 * Math.sqrt(1 - f * 0.4), y = -24 + f * 36 + Math.cos(i * 1.7) * 7, r = 24 - Math.abs(x) * 0.13 + (i % 5) * 1.6;
        const dark = `${Math.round(74 - 52 * f)},${Math.round(78 - 54 * f)},${Math.round(116 - 74 * f)}`;
        c.save(); c.translate(x, y); c.scale(1.5, 0.72); radial(c, r, [[0, `rgba(${dark},.5)`], [0.5, `rgba(${dark},.28)`], [1, `rgba(${dark},0)`]]); c.restore();
      }
    } },
    // A dark heart in a cage of light.
    { name: 'charge', w: 34, h: 34, draw: (c) => {
      disc(c, 0, 0, 15.5, '#06101f'); radial(c, 13, [[0, '#e6f6ff'], [0.3, '#5ab8ff'], [0.62, '#16407c'], [1, '#071428']]);
      c.lineCap = 'round';
      for (let i = 0; i < 3; i++) { const a = i * 2.094; c.beginPath(); c.arc(0, 0, 14, a, a + 1.35); c.lineWidth = 3; c.strokeStyle = '#bfe4ff'; c.stroke(); }
    } },
    { name: 'drone', w: 26, h: 24, draw: (c) => {
      for (const x of [-8.5, 8.5]) { c.fillStyle = 'rgba(200,255,214,.4)'; c.beginPath(); c.ellipse(x, 0, 4.4, 8.5, 0, 0, 7); c.fill(); box(c, x - 1, -8, 2, 16, '#e6ddc8'); }
      const hull = whole([[0, -11], [-4.5, -4], [-10, -1], [-10, 2.5], [-4.5, 4], [-3, 9], [0, 10]]);
      trace(c, hull); c.lineWidth = 2.6; c.strokeStyle = '#08140e'; c.stroke(); c.fillStyle = '#d9d0b6'; c.fill();
      poly(c, [[0, -10], [4, -4], [9, -1], [9, 2], [4, 3], [0, 9]], 1, '#8f9a86'); eye(c, 0, -2.5, 2.6, 2.6, '#57e07d', '#fff');
    } },
    // The three things only a Power Shot stops. Round and marked, so none looks like a machine.
    { name: 'bomb', w: 62, h: 66, draw: (c) => {
      for (const x of [-13, 13]) poly(c, whole([[0, -30], [x / 2, -30], [x, -15], [x / 3, -12]]), 1, '#6d7f86');
      disc(c, 0, 4, 25, '#1a0506'); disc(c, 0, 4, 22, '#3a2a2e'); disc(c, -6, -3, 9, '#5d4a4f');
      box(c, -22, 0, 44, 9, '#ff4a35'); box(c, -7, -20, 14, 6, '#ffd36a');
      poly(c, whole([[0, -5], [-9, 14], [0, 14]]), 1, '#ffe14d'); box(c, -1.4, 1, 2.8, 7, '#1a0506'); box(c, -1.4, 10, 2.8, 2.6, '#1a0506');
    } },
    { name: 'courier', w: 66, h: 48, draw: (c) => {
      poly(c, [[-31, -6], [-14, -11], [-14, 1], [-28, 4]], 1, '#8fadb0');
      c.beginPath(); c.roundRect(-18, -15, 40, 24, 9); c.lineWidth = 4; c.strokeStyle = '#1b1204'; c.stroke(); c.fillStyle = '#ffd34d'; c.fill();
      box(c, -14, -11, 30, 5, '#fff3bd'); disc(c, 13, -2, 5, '#1b1204'); disc(c, 14, -3, 2.4, '#ffffff');
      box(c, -9, 9, 20, 11, '#8a5a1e'); box(c, -9, 12, 20, 2.6, '#ffd34d'); disc(c, 1, 14, 3, '#fff3bd');
    } },
    { name: 'beacon', w: 60, h: 64, draw: (c) => {
      const cage = whole([[0, -29], [-14, -13], [-20, 4], [-12, 22], [0, 29]]);
      trace(c, cage); c.lineWidth = 5; c.strokeStyle = '#14071f'; c.lineJoin = 'round'; c.stroke(); c.fillStyle = '#5b4a78'; c.fill();
      poly(c, whole([[0, -21], [-8, -7], [-11, 4], [-6, 15], [0, 20]]), 1, '#14071f'); disc(c, 0, 1, 8.5, '#c08bff'); disc(c, 0, 1, 4.5, '#ffffff');
    } },
    // Hostile: spiked, ringed in black, with a hot heart. It points the way it flies.
    { name: 'bolt', w: 26, h: 34, draw: (c) => {
      const spike = whole([[0, -16], [-4, -5], [-11, 1], [-6, 5], [-7, 13], [0, 9]]);
      c.lineJoin = 'round'; trace(c, spike); c.lineWidth = 5; c.strokeStyle = '#0a0308'; c.stroke(); c.fillStyle = '#ff2f2a'; c.fill();
      trace(c, spike); c.lineWidth = 1.2; c.strokeStyle = '#ffb29a'; c.stroke();
      poly(c, whole([[0, -11], [-3, -2], [-5, 2], [0, 6]]), 1, '#ffb347'); disc(c, 0, -0.5, 3, '#fff');
    } },
    // A fat brass slug.
    { name: 'slug', w: 14, h: 20, draw: (c) => {
      c.beginPath(); c.roundRect(-5, -8.5, 10, 17, [5, 5, 2, 2]); c.lineWidth = 3; c.strokeStyle = '#120c04'; c.stroke(); c.fillStyle = '#ffd36a'; c.fill();
      c.fillStyle = '#fff6d0'; c.beginPath(); c.roundRect(-3, -6.5, 4, 11, 2); c.fill(); box(c, -5, 5, 10, 3.2, '#c8782a');
    } },
    { name: 'blade', w: 52, h: 52, draw: c => saw(c, 8) },
    { name: 'cutter', w: 52, h: 52, draw: c => saw(c, 12) },
    { name: 'saw', w: 52, h: 52, draw: c => saw(c, 18) },
    { name: 'boulder', w: 104, h: 104, draw: c => meteor(c, false) },
    { name: 'starRock', w: 108, h: 108, draw: c => meteor(c, true) },
    { name: 'capsule', w: 36, h: 48, draw: c => {
      c.beginPath(); c.roundRect(-14, -21, 28, 42, 12);
      c.lineWidth = 4; c.strokeStyle = '#20141b'; c.stroke(); c.fillStyle = '#fff'; c.fill(); c.clip();
      for (const y of [-21, 12]) {
        box(c, -14, y, 28, 9, '#734826'); box(c, -8, y, 19, 9, '#f3b34d'); box(c, 4, y, 4, 9, '#fff2b8');
      }
      box(c, -14, -13, 28, 26, '#12212b');
      poly(c, [[1, -11], [-8, 2], [-1, 2], [-3, 11], [8, -3], [2, -3]], 1, '#fff');
      box(c, 10, -8, 2, 14, '#c4deed');
    } },
    // A bite out of the roofs: ragged, black, with bent girders sticking out.
    { name: 'scar', w: 84, h: 56, draw: (c) => {
      c.save(); c.scale(1, 0.62); radial(c, 41, [[0, 'rgba(6,5,9,.9)'], [0.62, 'rgba(6,5,9,.62)'], [1, 'rgba(6,5,9,0)']]); c.restore();
      poly(c, [[-31, -3], [-24, -13], [-18, -8], [-12, -18], [-6, -10], [1, -15], [7, -7], [13, -17], [19, -8], [27, -12], [31, -1], [25, 9], [15, 7], [8, 15], [-1, 10], [-9, 16], [-17, 9], [-27, 10]], 1, '#08070b');
      for (const line of [[[-20, -4], [-25, -19], [-20, -24]], [[-3, -6], [-1, -21]], [[16, -5], [22, -20], [27, -21]]] as const) { stroke(c, line, 2.6, '#08070b'); stroke(c, line, 1.1, '#5c5258'); }
      poly(c, [[-19, -1], [-9, -7], [0, -3], [11, -6], [19, 1], [8, 5], [-2, 3], [-12, 6]], 1, '#3a1410');
      stroke(c, [[-16, 0], [-8, -3], [0, 1], [9, -2], [16, 2]], 1.6, '#ff7a34');
    } },
    { name: 'mine', w: 26, h: 26, draw: (c) => { gear(c, 12, 6, '#3c5a4a', '#0b1812', '#0b1812'); radial(c, 5.5, [[0, '#fff'], [0.4, '#8dffae'], [1, 'rgba(60,190,100,.2)']]); } },
  ];
}

/** The machine lettering of names and shouts: square, heavy, outlined. */
function lettering(measure: (font: string, text: string) => number): Spec<PicName>[] {
  const list: Spec<PicName>[] = [];
  for (const [prefix, size, outline] of [['big', 46, 4], ['small', SMALL_FONT, 2.2]] as const) for (const letter of LETTERS) {
    const font = `900 ${size}px ${FONT}`;
    list.push({ name: `${prefix}:${letter}`, w: Math.ceil(measure(font, letter)) + outline * 2, h: size * 1.1, draw: (c) => {
      c.font = font; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
      c.lineWidth = outline * 2; c.strokeStyle = 'rgba(4,8,14,.95)'; c.strokeText(letter, 0, size * 0.04);
      c.fillStyle = '#fff'; c.fillText(letter, 0, size * 0.04);
    } });
  }
  return list;
}

function lightShapes(): Spec<PicName>[] {
  const spin = (c: Ctx, n: number, draw: (i: number) => void) => { for (let i = 0; i < n; i++) { c.save(); c.rotate((i / n) * Math.PI * 2); draw(i); c.restore(); } };
  return [
    { name: 'flame', w: 32, h: 52, draw: (c) => {
      const body = (k: number, a: number) => { c.beginPath(); c.moveTo(0, -25 * k); c.bezierCurveTo(5 * k, -10 * k, 14 * k, -2 * k, 13 * k, 10 * k); c.bezierCurveTo(12 * k, 24 * k, -12 * k, 24 * k, -13 * k, 10 * k); c.bezierCurveTo(-13 * k, 2 * k, -3 * k, -6 * k, 0, -25 * k); c.closePath(); c.fillStyle = white(a); c.fill(); };
      c.translate(0, 2); body(1, 0.35); body(0.8, 0.5); c.translate(0, 4); body(0.5, 1);
    } },
    { name: 'swirl', w: 160, h: 160, draw: (c) => {
      c.lineCap = 'round';
      spin(c, 4, () => { for (let k = 0; k < 26; k++) { const a = k * 0.115, r = 78 * (1 - k / 27) ** 0.8; c.beginPath(); c.arc(0, 0, r, a, a + 0.15); c.lineWidth = 1.5 + 11 * (k / 26) * (1 - k / 30); c.strokeStyle = white(0.14 + 0.72 * (k / 26)); c.stroke(); } });
    } },
    { name: 'disc', w: 160, h: 160, scale: 1, draw: (c) => radial(c, 80, [[0, white(1)], [0.72, white(0.92)], [0.9, white(0.5)], [1, white(0)]]) },
    { name: 'cell', w: 64, h: 64, draw: (c) => {
      const hex: Pts = Array.from({ length: 6 }, (_, i) => [Math.cos(i * 1.0472 + 0.5236) * 28, Math.sin(i * 1.0472 + 0.5236) * 28] as const);
      trace(c, hex); c.fillStyle = white(0.16); c.fill(); c.lineJoin = 'round'; c.lineWidth = 6; c.strokeStyle = white(0.25); c.stroke(); c.lineWidth = 2; c.strokeStyle = white(1); c.stroke();
    } },
    { name: 'shard', w: 20, h: 28, draw: (c) => { poly(c, [[-2, -13], [8, 3], [1, 13], [-8, 5]], 1, white(0.55)); poly(c, [[-2, -13], [1, 13], [-8, 5]], 1, white(1)); } },
    // Ice that grows from the edge of the screen. The root is at the bottom.
    { name: 'crystal', w: 70, h: 190, draw: (c) => {
      for (const [x, w, h, lean] of [[-14, 11, 96, -9], [15, 12, 118, 12], [0, 17, 184, 2]] as const) {
        poly(c, [[x - w, 95], [x - w * 0.8 + lean * 0.5, 95 - h * 0.62], [x + lean, 95 - h], [x + w * 0.7 + lean * 0.5, 95 - h * 0.7], [x + w, 95]], 1, white(0.36));
        poly(c, [[x - w, 95], [x - w * 0.8 + lean * 0.5, 95 - h * 0.62], [x + lean, 95 - h], [x + lean * 0.4, 95 - h * 0.4], [x, 95]], 1, white(0.5));
        stroke(c, [[x - w * 0.8 + lean * 0.5, 95 - h * 0.62], [x + lean, 95 - h], [x + w * 0.7 + lean * 0.5, 95 - h * 0.7]], 1.8, white(0.95));
      }
    } },
    { name: 'frost', w: 160, h: 160, draw: (c) => {
      radial(c, 80, [[0, white(0.5)], [0.6, white(0.24)], [0.93, white(0.2)], [0.965, white(0.7)], [1, white(0)]]);
      c.lineCap = 'round';
      spin(c, 6, () => { stroke(c, [[0, 0], [70, 0]], 3, white(0.9)); for (const x of [26, 44, 58]) for (const s of [-1, 1]) stroke(c, [[x, 0], [x + 11, s * 11]], 2.2, white(0.75)); });
    } },
    // Light around something black.
    { name: 'corona', w: 240, h: 240, scale: 1.2, draw: (c) => {
      spin(c, 24, (i) => poly(c, [[58, -5], [i % 3 === 0 ? 118 : i % 2 ? 84 : 98, 0], [58, 5]], 1, white(0.2)));
      radial(c, 118, [[0, white(0)], [0.44, white(0)], [0.485, white(1)], [0.56, white(0.6)], [0.74, white(0.16)], [1, white(0)]]);
    } },
    // The front of a warden's shield, an arc of plates. Its outer edge is 40 from the middle.
    { name: 'shield', w: 88, h: 88, draw: (c) => {
      radial(c, 40, [[0, white(0)], [0.7, white(0.05)], [0.94, white(0.2)], [1, white(0.05)]]);
      c.beginPath(); c.arc(0, 0, 39, 0, 7); c.lineWidth = 1.4; c.strokeStyle = white(0.5); c.stroke();
      for (let i = 0; i < 5; i++) { const a = 0.35 + i * 0.5; c.beginPath(); c.arc(0, 0, 38, a, a + 0.42); c.lineWidth = 7; c.strokeStyle = 'rgba(6,16,34,.8)'; c.stroke(); c.lineWidth = 4.4; c.strokeStyle = white(1); c.stroke(); }
    } },
    { name: 'star', w: 24, h: 24, draw: (c) => poly(c, Array.from({ length: 8 }, (_, i) => { const r = i % 2 ? 4 : 11, a = i * 0.7854; return [Math.cos(a) * r, Math.sin(a) * r] as const; }), 1, '#fff') },
    { name: 'plus', w: 14, h: 14, draw: (c) => { c.fillStyle = 'rgba(40,6,26,.9)'; c.fillRect(-6.5, -3.2, 13, 6.4); c.fillRect(-3.2, -6.5, 6.4, 13); c.fillStyle = '#fff'; c.fillRect(-5, -1.7, 10, 3.4); c.fillRect(-1.7, -5, 3.4, 10); } },
    { name: 'tick', w: 40, h: 34, draw: (c) => { c.lineCap = c.lineJoin = 'round'; for (const [w, colour] of [[11, 'rgba(4,14,24,.9)'], [6, '#fff']] as const) stroke(c, [[-12, 1], [-3, 10], [13, -9]], w, colour); } },
    // What an elite leaves behind.
    { name: 'core', w: 46, h: 52, draw: (c) => {
      const gem = whole([[0, -21], [-13, -9], [-15, 5], [0, 21]]);
      c.lineJoin = 'round'; trace(c, gem); c.lineWidth = 5; c.strokeStyle = '#1a0f05'; c.stroke(); c.fillStyle = '#ffc24a'; c.fill();
      poly(c, [[0, -21], [-13, -9], [0, -4]], 1, '#fff6d8'); poly(c, [[-13, -9], [-15, 5], [0, 21], [0, -4]], 1, '#ffd97a'); poly(c, [[13, -9], [15, 5], [0, 21], [0, -4]], 1, '#e08a24');
      trace(c, gem); c.lineWidth = 1.6; c.strokeStyle = '#fffbe8'; c.stroke();
    } },
  ];
}

/** Enamel and brass, baked once per carriage including wheels and windows. */
function carriage(c: Ctx, engine: boolean) {
  const brass = '#e8a94b', iron = '#18141d', light = '#fff3ac';
  function panel(x: number, y: number, w: number, h: number, r: number, fill: string) {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fillStyle = fill;
    c.fill();
    c.strokeStyle = iron;
    c.lineWidth = 1.6;
    c.stroke();
  }
  for (const x of [-16, 0, 16]) {
    disc(c, x, 11, 8, iron);
    disc(c, x, 11, 5.5, brass);
    disc(c, x, 11, 3.5, '#513037');
  }
  panel(-19, 10, 38, 3, 1.5, brass);
  panel(-28, -13, 56, 22, 9, engine ? '#983b2e' : '#205666');
  panel(-26, -19, engine ? 27 : 52, 21, 6, engine ? '#bb5934' : '#348392');
  panel(-28, -20, engine ? 31 : 56, 5, 2.5, brass);
  for (let i = 0; i < (engine ? 2 : 4); i++) panel(-23 + 12 * i, -13, 10, 11, 4, light);
  panel(-28, 3, 56, 5, 2.5, brass);
  if (engine) {
    panel(9, -20, 10, 12, 4, iron);
    panel(6, -22, 16, 6, 3, brass);
    disc(c, 24, -4, 6, brass);
    disc(c, 24, -4, 4, light);
  } else {
    disc(c, 0, -21, 6, iron);
    disc(c, 0, -21, 4, brass);
    disc(c, 0, -21, 2, light);
  }
}

function specs(measure: (font: string, text: string) => number, city: readonly Spec<BossPic>[]): Spec<PicName>[] {
  const list: Spec<PicName>[] = [
    { name: 'musicNote', w: 24, h: 32, draw: c => {
      c.fillStyle = '#fff';
      c.beginPath(); c.ellipse(-4, 10, 6, 4, -.4, 0, 2 * Math.PI); c.fill();
      c.lineWidth = 2.6; c.lineCap = 'round'; c.strokeStyle = '#fff';
      c.beginPath(); c.moveTo(.8, 9); c.lineTo(.8, -13);
      c.bezierCurveTo(3, -8, 10, -11, 8, -3); c.stroke();
    } },
    { name: 'engineCar', w: 64, h: 56, draw: c => carriage(c, true) },
    { name: 'lampCar', w: 64, h: 56, draw: c => carriage(c, false) },
    { name: 'solid', w: 8, h: 8, inset: 2, draw: (c) => { c.fillStyle = '#fff'; c.fillRect(-4, -4, 8, 8); } },
    // A strip that is brightest along its middle: every beam, trail and spark.
    { name: 'soft', w: 8, h: 32, inset: 2, draw: (c) => {
      const g = c.createLinearGradient(0, -16, 0, 16);
      for (let i = 0; i <= 16; i++) { const f = 1 - Math.abs(i / 8 - 1); g.addColorStop(i / 16, white(f * f * (3 - 2 * f))); }
      c.fillStyle = g; c.fillRect(-4, -16, 8, 32);
    } },
    { name: 'glow', w: 96, h: 96, draw: (c) => radial(c, 48, [[0, white(1)], [0.12, white(0.82)], [0.3, white(0.42)], [0.6, white(0.11)], [1, white(0)]]) },
    { name: 'flare', w: 64, h: 64, draw: (c) => {
      radial(c, 14, [[0, white(1)], [0.4, white(0.6)], [1, white(0)]]);
      for (const turn of [0, Math.PI / 2]) {
        c.save(); c.rotate(turn);
        const g = c.createLinearGradient(-32, 0, 32, 0);
        g.addColorStop(0, white(0)); g.addColorStop(0.5, white(1)); g.addColorStop(1, white(0));
        c.fillStyle = g; c.beginPath(); c.moveTo(-32, 0); c.lineTo(0, -3.4); c.lineTo(32, 0); c.lineTo(0, 3.4); c.closePath(); c.fill(); c.restore();
      }
    } },
    { name: 'spark', w: 10, h: 10, draw: (c) => radial(c, 5, [[0, white(1)], [0.45, white(0.95)], [1, white(0)]]) },
    // The outer edge of the stroke is the true radius: 80 units at scale 1.
    { name: 'ring', w: 160, h: 160, draw: (c) => {
      radial(c, 80, [[0, white(0)], [0.62, white(0)], [0.9, white(0.26)], [0.945, white(0.5)], [0.955, white(1)], [0.99, white(1)], [1, white(0)]]);
    } },
    { name: 'waveFront', w: 8, h: 32, scale: 1, inset: 1, draw: c => {
      box(c, -4, -16, 8, 32, '#5ab8ff');
      box(c, -4, -6, 8, 12, '#e4f6ff');
    } },
    { name: 'shock', w: 160, h: 160, draw: (c) => radial(c, 80, [[0, white(0)], [0.5, white(0)], [0.82, white(0.55)], [0.9, white(0.75)], [1, white(0)]]) },
    { name: 'chunk', w: 10, h: 10, draw: (c) => { poly(c, [[-0.8, -0.3], [0.1, -0.9], [0.9, 0.1], [0.2, 0.8], [-0.6, 0.6]], 5, '#4d4662'); poly(c, [[-0.8, -0.3], [0.1, -0.9], [0.3, -0.1], [-0.4, 0.1]], 5, '#cdbbdc'); } },
    { name: 'smoke', w: 64, h: 64, draw: (c) => {
      for (const [x, y, r] of [[0, 0, 26], [-10, 6, 20], [11, 5, 19], [3, -10, 20]] as const) { c.save(); c.translate(x, y); radial(c, r, [[0, white(0.3)], [0.6, white(0.16)], [1, white(0)]]); c.restore(); }
    } },
    // One burst of fire with a torn edge and dark folds. Two or three of them, turned against each other, are an explosion.
    { name: 'blaze', w: 176, h: 176, scale: 1, inset: 1, draw: (c) => {
      const size = 176, image = c.createImageData(size, size);
      const lattice = (x: number, y: number) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
      const cloud = (x: number, y: number) => {
        const x0 = Math.floor(x), y0 = Math.floor(y), u = x - x0, v = y - y0, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
        return (lattice(x0, y0) * (1 - a) + lattice(x0 + 1, y0) * a) * (1 - b) + (lattice(x0, y0 + 1) * (1 - a) + lattice(x0 + 1, y0 + 1) * a) * b;
      };
      for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
        const x = (px + 0.5) / size * 2 - 1, y = (py + 0.5) / size * 2 - 1, r = Math.hypot(x, y) || 0.001, i = (py * size + px) * 4;
        // The noise is stretched along the way out, so the folds run from the middle to the rim.
        const ux = x / r, uy = y / r, folds = cloud(ux * 4.2 + 20 + r, uy * 4.2 + 20 + r) * 0.6 + cloud(ux * 9 + 60 + r * 3, uy * 9 + 60 - r * 3) * 0.4;
        const puff = cloud(x * 6 + 100, y * 6 + 100) * 0.6 + cloud(x * 14 + 150, y * 14 + 150) * 0.4;
        const rim = 0.42 + folds * 0.62 + (puff - 0.5) * 0.24, edge = Math.max(0, Math.min(1, (Math.min(rim, 0.97) - r) / 0.13));
        const light = 0.42 + 0.58 * Math.max(0, Math.min(1, (puff * 0.7 + folds * 0.5 - 0.3) * 1.7 + (0.4 - r) * 0.9));
        image.data[i] = image.data[i + 1] = image.data[i + 2] = 255 * light;
        image.data[i + 3] = 255 * edge * edge * (3 - 2 * edge);
      }
      const at = c.getTransform();
      c.putImageData(image, at.e - size / 2, at.f - size / 2);
    } },
    // Bright at the rim of the screen, clear in the middle. Small on purpose: it is all gradient.
    { name: 'edge', w: 135, h: 240, scale: 1, inset: 1, draw: (c) => {
      const image = c.createImageData(135, 240);
      for (let y = 0; y < 240; y++) for (let x = 0; x < 135; x++) {
        const dx = Math.max(0, 1 - Math.min(x, 134 - x) / 40), dy = Math.max(0, 1 - Math.min(y, 239 - y) / 48);
        const i = (y * 135 + x) * 4;
        image.data[i] = image.data[i + 1] = image.data[i + 2] = 255;
        image.data[i + 3] = 255 * Math.min(1, dx * dx + dy * dy);
      }
      const at = c.getTransform();
      c.putImageData(image, at.e - 67.5, at.f - 120);
    } },
    // The charged bomb of a Power Shot: a dark steel ball, brass caps and a window full of light.
    { name: 'voltBomb', w: 34, h: 34, draw: c => {
      const ball = c.createRadialGradient(4, -5, 1, 0, 0, 15);
      ball.addColorStop(0, '#8fa6b8'); ball.addColorStop(0.45, '#3f5266'); ball.addColorStop(1, '#141a2a');
      c.beginPath(); c.arc(0, 0, 14, 0, 7); c.fillStyle = ball; c.fill(); c.lineWidth = 2.2; c.strokeStyle = '#10121f'; c.stroke();
      c.save(); c.beginPath(); c.arc(0, 0, 13, 0, 7); c.clip();
      box(c, -14, -3.2, 28, 6.4, '#c98a35'); box(c, -14, -3.2, 28, 1.6, '#ffd97a');
      c.restore();
      const light = c.createRadialGradient(0, 0, 0, 0, 0, 8);
      light.addColorStop(0, '#ffffff'); light.addColorStop(0.45, '#b9f4ff'); light.addColorStop(1, '#2fa8ff');
      c.beginPath(); c.arc(0, 0, 7.5, 0, 7); c.fillStyle = light; c.fill(); c.lineWidth = 1.8; c.strokeStyle = '#ffd97a'; c.stroke();
    } },
    { name: 'missile', w: 24, h: 32, draw: c => missileShape(c, '#4af28e', '#128369') },
    { name: 'mini-missile', w: 24, h: 32, draw: c => missileShape(c, '#afffa0', '#41b369') },
    { name: 'warhead', w: 44, h: 68, draw: warheadShape },
    { name: 'rocket', w: 24, h: 32, draw: c => rocketShape(c, '#ffb347', '#d65a24') },
  ];
  list.push(...shotShapes(), ...lightShapes(), ...enemySpecs(), ...machineParts(), ...city.filter(s => s.name === 'ghost'), ...lettering(measure));
  LOCK_SIZE.forEach((r, i) => list.push({ name: `lock${i as 0 | 1 | 2 | 3}`, w: r * 2 + 8, h: r * 2 + 8, draw: (c) => {
    const arm = 3 + r * 0.17;
    for (const [width, colour] of [[3.4, 'rgba(6,20,34,.7)'], [1.6, '#fff']] as const) {
      c.lineWidth = width; c.strokeStyle = colour; c.lineCap = 'square';
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        c.beginPath(); c.moveTo(sx * r, sy * (r - arm)); c.lineTo(sx * r, sy * r); c.lineTo(sx * (r - arm), sy * r); c.stroke();
      }
    }
  } }));
  const glyph = (name: PicName, text: string, size: number, outline: number) => {
    const font = `800 ${size}px ${FONT}`, w = Math.ceil(measure(font, text));
    list.push({ name, w: w + outline * 2, h: size * 1.16, draw: (c) => {
      c.font = font; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
      c.lineWidth = outline * 2; c.strokeStyle = 'rgba(4,12,18,.9)'; c.strokeText(text, 0, size * 0.04);
      c.fillStyle = '#fff'; c.fillText(text, 0, size * 0.04);
    } });
  };
  for (let d = 0; d < 10; d++) { glyph(`n${d}`, String(d), 28, 2.6); glyph(`b${d}`, String(d), 62, 4); }
  glyph('nk', 'k', 28, 2.6);
  glyph('nm', 'm', 28, 2.6);
  glyph('word', 'Wave', 62, 4);
  return list;
}

// The mirror warning also uses the ghost, so it stays on the page.
const CITY_PARTS: Record<Exclude<BossId, keyof typeof FOUNDRY | SkyBossId>, readonly BossPic[]> = {
  rivetmaw: ['maw0', 'maw1', 'mawx', 'chin', 'ram', 'gun', 'girder'],
  'spindle-nest': ['spool0', 'spool1', 'base0', 'base1', 'drum0', 'drum1', 'drumx', 'nestface0', 'nestface1', 'spider', 'egg', 'hatch', 'torch'],
  kilnback: ['dome0', 'dome1', 'domex', 'stack', 'claw', 'nozzle', 'vent'],
  splitjaw: ['crescent0', 'crescent1', 'crescentx', 'knot0', 'knot1'],
  'hail-cabinet': ['chest0', 'chest1', 'chestx', 'cage', 'blades', 'spear', 'pump', 'coils'],
  'siege-parliament': ['face0', 'face1', 'facex', 'verdict', 'wheel'],
  shuttlewight: ['prow0', 'prow1', 'prowx', 'cradle', 'reel', 'bobbin', 'trolley', 'net', 'needle'],
  ladlejack: ['jack0', 'jack1', 'jackx', 'strut', 'boot', 'ladle0', 'ladle1', 'ladlex', 'crank', 'hook', 'slag'],
  twinpane: ['pane0', 'pane1', 'panex', 'hinge', 'panel'],
  'hollow-crown': ['tower0', 'tower1', 'towerx', 'leaf', 'jewel0', 'jewel1', 'bell', 'lamp', 'gate'],
};

const SIDE = SLOT.width;
interface Place { x: number; y: number; w: number; h: number; scale: number }

function pack(list: readonly Spec[], ratio: number) {
  const places = new Map<string, Place>();
  const boxes = list.map(s => {
    const scale = Math.min(s.scale ?? ratio, ratio);
    return { name: s.name, scale, w: Math.ceil(s.w * scale) + PAD * 2, h: Math.ceil(s.h * scale) + PAD * 2 };
  });
  let x = 0, y = 0, shelf = 0;
  for (const { name, w, h, scale } of boxes.sort((a, b) => b.h - a.h)) {
    if (x + w > SIDE) { x = 0; y += shelf; shelf = 0; }
    places.set(name, { x, y, w, h, scale });
    x += w; shelf = Math.max(shelf, h);
  }
  return { list, places, height: y + shelf };
}

/** Paint the current family and the two bosses in place. Existing UVs stay valid. */
export let loadEnemies: (look: LookName) => void = () => {};
export let loadBosses: (wanted: readonly BossId[]) => void = () => {};

export function makeAtlas(scene: Phaser.Scene, key: string, ratio: number): Atlas {
  const canvas = document.createElement('canvas'), c = canvas.getContext('2d')!;
  const sharp = Math.min(ratio, SLOT.scale), city = bossSpecs(sharp);
  const all = specs((font, text) => { c.font = font; return c.measureText(text).width; }, city);
  // Measure all bosses, but only paint the two in play.
  const bosses = new Map<BossId, ReturnType<typeof pack>>();
  for (const id of [...Object.keys(CITY_PARTS), ...Object.keys(FOUNDRY)] as Exclude<BossId, SkyBossId>[]) {
    const list: Spec[] = isLate(id)
      ? Object.entries(FOUNDRY[id].pieces).map(([name, piece]) => ({ name, ...piece }))
      : city.filter(s => CITY_PARTS[id].includes(s.name));
    bosses.set(id, pack(list, sharp));
  }
  const slotHeight = Math.max(...Array.from(bosses.values(), slot => slot.height));
  let density = ratio, field = pack(all, density);
  while (field.height + 2 * slotHeight > SIDE) {
    density -= 0.05;
    if (density < 0.9) throw new Error('Battle atlas is full');
    field = pack(all, density);
  }
  canvas.width = SIDE; canvas.height = field.height + 2 * slotHeight;
  const atlas: Record<string, Pic> = {};
  function paint(s: Spec, at: Place, top: number, pics?: Record<string, Pic>) {
    const { x, w, h, scale } = at, y = at.y + top, cx = x + w / 2, cy = y + h / 2;
    c.save();
    c.beginPath(); c.rect(x, y, w, h); c.clip();
    c.setTransform(scale, 0, 0, scale, cx, cy);
    s.draw(c, scale);
    c.restore();
    if (!pics) return;
    const inset = s.inset ?? 0, pw = s.w * scale - inset * 2, ph = s.h * scale - (s.name === 'soft' ? 0 : inset * 2);
    // Phaser 4 counts v from the bottom.
    pics[s.name] = { uv: { u0: (cx - pw / 2) / SIDE, v0: 1 - (cy - ph / 2) / canvas.height, u1: (cx + pw / 2) / SIDE, v1: 1 - (cy + ph / 2) / canvas.height }, w: s.w, h: s.h };
  }
  for (const s of all) paint(s, field.places.get(s.name)!, 0, atlas);
  const texture = registerCanvas(scene, key, canvas);
  let world = WORLDS.night;
  loadEnemies = look => {
    if (world === WORLDS[look]) return;
    world = WORLDS[look];
    for (const s of enemySpecs(world, ORIGINALS)) {
      const at = field.places.get(s.name)!;
      c.clearRect(at.x, at.y, at.w, at.h);
      paint(s, at, 0);
    }
    texture.source[0]!.update();
  };
  const held: (BossId | null)[] = [null, null];
  latePics.clear();
  loadBosses = ids => {
    const wanted: BossId[] = ids.map(drawnAs);
    const missing = [...new Set(wanted)].filter(id => !held.includes(id));
    for (const id of missing) {
      const empty = held.indexOf(null), free = empty < 0 ? held.findIndex(h => !wanted.includes(h!)) : empty;
      if (free < 0) break;
      if (held[free]) latePics.delete(held[free]);
      const slot = bosses.get(id)!, top = field.height + free * slotHeight;
      c.clearRect(0, top, SIDE, slotHeight);
      const pics: Record<string, Pic> = {};
      for (const s of slot.list) paint(s, slot.places.get(s.name)!, top, pics);
      if (isLate(id)) latePics.set(id, pics);
      else Object.assign(atlas, pics);
      held[free] = id;
    }
    if (missing.length) texture.source[0]!.update();
  };
  return atlas as Atlas;
}

/** Card previews paint the same source shapes without a WebGL texture. */
export function formArt(): Atlas {
  return Object.fromEntries(specs(() => 0, []).map(s => [s.name, s])) as unknown as Atlas;
}
