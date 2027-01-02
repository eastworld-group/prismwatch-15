import { signal } from './duels';
import type { PixelSprite } from '../../art/pixel/types';
import type { BossState } from '../../contracts';
import { JAW } from '../../data/duel';
import { arc, clamp } from './paint';
import { grid, piece, snap, stamp } from './pixels';
import type { Rig } from './rig';
import type { Lettering } from './text';

const ink = 0x1d1124, brass = 0xfab451, tau = Math.PI * 2;
const crack = [[-5, -21], [1, -11], [-6, -4], [5, 2], [-2, 10], [4, 21]] as const;

/** Cut along the dark gap between the rows of teeth. Keep the two outer pistons rigid. */
export function jawBody(r: Rig, s: PixelSprite, boss: BossState, calm: boolean) {
  const { bodies } = r.layers, { unit } = grid;
  const [bx, by] = s.box, left = snap(r.x) - 122 * unit, top = snap(r.y) - 78 * unit;
  const d = boss.duel!, recoil = boss.stunned ? Math.max(0, 1 - (JAW.open - boss.stunned) / 32) : 0;
  const opening = boss.attack ? Math.min(1, boss.attack.tick / 76) : Math.max(recoil, d.dive / JAW.dive);
  const loose = boss.stunned ? Math.min(1, (JAW.open - boss.stunned) / 32, boss.stunned / 55) : 0;
  const rear = Math.round((calm ? 5 : 16) * opening), hang = Math.round(12 * opening + 25 * loose);
  const part = (x: number, y: number, w: number, h: number, dy: number) =>
    stamp(bodies, piece(s.sheet, bx! + x, by! + y, w, h), left + x * unit, top + (y + dy) * unit, r.shade);
  const gap = rear + hang;
  if (gap) {
    const y = top + (106 + (hang - rear) / 2) * unit;
    bodies.sprite(r.atlas.solid, left + 126 * unit, y, 76 * unit / 8, (gap + 2) * unit / 8, 0, 0x30142b, 1);
    for (const side of [90, 162]) {
      bodies.sprite(r.atlas.solid, left + side * unit, y, 1.25 * unit, gap * unit / 8, 0, ink, 1);
      bodies.sprite(r.atlas.solid, left + side * unit, y, 0.6 * unit, gap * unit / 8, 0, 0x815356, 1);
    }
  }
  part(0, 0, 245, 106, -rear);
  // Extend the two piston shafts from their own metal.
  if (rear) {
    part(0, 106 - rear, 82, rear, 0);
    part(170, 106 - rear, 75, rear, 0);
  }
  part(0, 106, 82, 60, 0);
  part(170, 106, 75, 60, 0);
  part(82, 106, 88, 60, hang);
}

/** A clock tied to the simulation's storm, independent of the shorter slam fuse. */
export function jawWarning(r: Rig, text: Lettering, b: BossState) {
  const { warn } = r.layers, { solid, glow } = r.atlas;
  const circle = (x: number, y: number, radius: number, tint: number) =>
    arc(warn, solid, x, y, 0, radius, 0, tau, 32, tint, 1);
  if (b.fury) {
    const x = 499, y = 235, seconds = Math.ceil(b.fury.in / 60), colour = seconds > 6 ? brass : 0xff8062;
    warn.sprite(solid, x, y - 28, 1.7, 1, 0, brass, 1);
    circle(x, y, 29, ink);
    arc(warn, solid, x, y, 23, 26, 0, tau, 32, colour, 1);
    text.write(warn, String(seconds), x, y, 1.15, 0xffefd0, 1, true);
    text.write(warn, 'STORM', x, y + 41, 0.77, colour, 1, true);
  }
  if (b.boss !== 'rivetmaw') return signal(r, b);
  const a = b.attack;
  if (!a) return;
  const m = a.marks[0]!, { x, y } = m, light = clamp(a.tick / 70, 0, 1);
  const hot = a.tick >= a.warnTicks * JAW.tapFrom && !b.duel!.tapped;
  const rim = hot ? 0x72fff2 : brass;
  warn.sprite(glow, x, y, 1.45, 1.45, 0, 0xff6214, 0.8 * light);
  circle(x, y, 25, ink);
  circle(x, y, 22, rim);
  circle(x, y, 18, 0xa83016);
  circle(x, y, 14, 0xff9632);
  for (let i = 0; i < 4; i++) {
    const angle = i * tau / 4 + a.tick / a.warnTicks * 2;
    warn.sprite(solid, x + Math.cos(angle) * 13, y + Math.sin(angle) * 13, 1.8, 0.6, angle, rim, 1);
  }
  circle(x, y, 8, 0xffeb91);
  const share = m.lit / m.need;
  for (let i = 1; i < crack.length; i++) {
    const pct = clamp(share * (crack.length - 1) - i + 1, 0, 1);
    if (!pct) break;
    const [u, v] = crack[i - 1]!, [w, h] = crack[i]!;
    warn.line(solid, x + u, y + v, x + u + (w - u) * pct, y + v + (h - v) * pct, 4, 4, ink, 1, 1);
  }
}
