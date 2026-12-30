import { describe, expect, it } from 'vitest';
import { SPRITES } from './manifest';
import { MOST, Rig, STILL, clothOf, type Bend } from './rig';

const looks = Object.entries(SPRITES).filter(([name]) => name.startsWith('rusty/') && !name.includes('@menu'));
const rigOf = (name: string) => { const s = SPRITES[name]!; return new Rig(s, s.box[3]!, clothOf(name), !s.throws && !s.strikes); };
/** The most he ever does, all at once. */
const wild: Bend = { down: 5, lean: -5, hip: -3, hop: 0, headX: MOST.head, headY: -MOST.head, nod: MOST.nod, kick: MOST.kick, swing: MOST.swing, breath: 1, sway: MOST.sway, wave: 2 };

describe('the net over Rusty', () => {
  it('lies still over every drawing until something pulls', () => {
    for (const [name] of looks) {
      const rig = rigOf(name);
      rig.bend(STILL);
      rig.moved.forEach((p, i) => { expect(Math.abs(p.x - rig.points[i]!.x) + Math.abs(p.y - rig.points[i]!.y)).toBeLessThan(name.includes('plain') ? 1e-9 : 4); });
    }
  });

  it('never folds over, tears or leaves the ground, whatever he does in whatever he wears', () => {
    for (const [name, s] of looks) {
      const rig = rigOf(name), { moved } = rig;
      for (const bend of [wild, { ...wild, lean: 5, hip: 3, headX: -MOST.head, headY: MOST.head, swing: -MOST.swing, wave: 5 }, { ...wild, down: 9, kick: 0 }]) {
        rig.bend(bend);
        for (const c of rig.cells) {
          const a = moved[c.a]!, b = moved[c.b]!, d = moved[c.d]!, e = moved[c.c]!;
          const area = (d.x - a.x) * (b.y - a.y) - (d.y - a.y) * (b.x - a.x) + (b.x - e.x) * (d.y - e.y) - (b.y - e.y) * (d.x - e.x);
          if (area <= 0) throw new Error(name + ' folds at ' + c.x + ',' + c.y);
        }
        for (let i = 0; i < moved.length; i++) if (Math.abs(rig.points[i]!.y + s.box[3]! - rig.boots) < 0.01) expect(Math.abs(moved[i]!.x - rig.points[i]!.x) + Math.abs(moved[i]!.y - rig.points[i]!.y)).toBeLessThan(0.01);
      }
    }
  });

  it('keeps a barrel straight and its helmet whole while it kicks and turns', () => {
    for (const [name, s] of looks) {
      const rig = rigOf(name);
      if (rig.barrel === null) continue;
      const base = s.box[3]!, from = { x: s.lens![0]! - s.pivot[0]!, y: Math.min(s.belt! - 4, s.lens![1]! + 13) - base }, to = { x: s.muzzle![0]! - s.pivot[0]!, y: s.muzzle![1]! - base };
      const spots = [0.1, 0.4, 0.7, 1].map(t => rig.at(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t, wild));
      const [a, , , z] = spots, long = Math.hypot(z!.x - a!.x, z!.y - a!.y);
      for (const p of spots) expect(Math.abs((p.x - a!.x) * (z!.y - a!.y) - (p.y - a!.y) * (z!.x - a!.x)) / long).toBeLessThan(1.2);
    }
  });
});
