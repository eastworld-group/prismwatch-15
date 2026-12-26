import type { FamilyId } from '../../contracts/content';
import type { SimEvent } from '../../contracts/events';
import type { PowerFlight, PowerState, ThreatState } from '../../contracts/sim';
import { TUNING } from '../../data/tuning';
import { POWER } from '../../data/power';
import { LIGHTNING, type Arcs } from './arcs';
import type { Atlas } from './atlas';
import type { Effects } from './effects';
import { drawBit } from './pixels';
import { bladePic } from './shots';
import { AMBER, arc, clamp, extent, FILL, ICE, type Layers, lerp, WHITE } from './paint';

const GOLD = 0xffd34d, SHOT = { ball: 0xffb45a, rocket: 0x62d8ff, beam: 0xff5a47, disc: 0x74c8ff } as const;
export const FAMILY: Readonly<Record<FamilyId, number>> = { fire: 0xff7a3c, ice: 0x8fe4ff, shock: 0xffe14d, blast: 0xff5f72, swarm: 0x7bea6a, force: 0xc79bff, city: 0x5fd6b4 };
interface Ray { x0: number; y0: number; x1: number; y1: number; tint: number; wide: number; age: number }
type Point = { readonly x: number; readonly y: number };

/** The robot's big shot, what only it can stop, and the attacks a family unlocks. */
export class Power {
  private readonly rays: Ray[] = [];

  constructor(private readonly atlas: Atlas, private readonly layers: Layers, private readonly effects: Effects, private readonly arcs: Arcs) {}

  clear(): void { this.rays.length = 0; }

  fired(e: Extract<SimEvent, { kind: 'power-fire' }>, muzzle: Point): void {
    const { effects, atlas } = this, tint = e.perfect ? GOLD : SHOT[e.shot], big = e.perfect ? 1.4 : 1;
    effects.pop(atlas.flare, muzzle.x, muzzle.y, 1.4 * big, 4.6 * big, 0.2, WHITE, 1, 0.3);
    effects.pop(atlas.glow, muzzle.x, muzzle.y, 1, 3 * big, 0.3, tint, 1, 0.2);
    effects.pop(atlas.shock, muzzle.x, muzzle.y, 0.2, 1.3 * big, 0.35, tint, 1, 0.2);
    effects.burst(muzzle.x, muzzle.y, e.perfect ? 24 : 12, 520, 0.4, 5, tint);
    if (e.shot === 'beam') this.rays.push({ x0: muzzle.x, y0: muzzle.y, x1: e.to.x, y1: e.to.y, tint, wide: POWER.beam.radius * 2.6 * big, age: 0 });
  }

  landed(e: Extract<SimEvent, { kind: 'power-hit' }>): void {
    const { effects, atlas } = this, tint = e.perfect ? GOLD : SHOT[e.shot];
    if (e.shot === 'disc') { effects.pop(atlas.star, e.x, e.y, 1, 2.4, 0.14, WHITE, 1, 0.3); effects.burst(e.x, e.y, 8, 380, 0.3, 4, tint); return; }
    if (e.shot === 'beam') { effects.pop(atlas.glow, e.x, e.y, 1, 2.6, 0.3, tint, 1, 0.2); return; }
    effects.splash(e.x, e.y, e.radius, tint);
    effects.pop(atlas.shock, e.x, e.y, 0.2, e.radius / 62, 0.3, tint, 0.75, 0.2);
  }

  popped(e: Extract<SimEvent, { kind: 'threat-pop' }>): void {
    const { effects, atlas } = this, tint = e.threat === 'bomb' ? 0xff6a3c : e.threat === 'courier' ? GOLD : 0xc08bff;
    effects.pop(atlas.flare, e.x, e.y, 2, 6, 0.25, WHITE, 1, 0.3);
    effects.pop(atlas.glow, e.x, e.y, 1.5, 4.5, 0.4, tint, 1, 0.25);
    effects.burst(e.x, e.y, 30, 620, 0.6, 6, tint);
    if (e.radius) effects.splash(e.x, e.y, e.radius, tint);
    effects.shatter(e.x, e.y, 10, 340, 1, tint);
  }

  struck(e: Extract<SimEvent, { kind: 'strike' }>): void {
    const { effects, atlas, arcs } = this, tint = FAMILY[e.family];
    if (e.family === 'shock') {
      arcs.add(LIGHTNING, e.x + (Math.random() - 0.5) * 60, -extent.sky, e.x, e.y, tint, 1.9);
      effects.pop(atlas.star, e.x, e.y, 1, 2.6, 0.16, WHITE, 1, 0.3); effects.pop(atlas.glow, e.x, e.y, 0.6, 1.8, 0.25, tint, 1, 0.2);
    } else if (e.family === 'ice') {
      effects.pop(atlas.crystal, e.x, e.y, 0.3, 1.1, 0.4, ICE, 1, 0.4); effects.pop(atlas.ring, e.x, e.y, 0.15, 0.55, 0.35, tint, 1, 0.3); effects.shatter(e.x, e.y, 4, 160, 0.6, ICE);
    } else {
      // It came from high up: a bright streak down to where it goes off.
      this.rays.push({ x0: e.x - 40, y0: -extent.sky, x1: e.x, y1: e.y, tint, wide: 26, age: 0 });
      effects.splash(e.x, e.y, e.radius, tint);
      effects.pop(atlas.flare, e.x, e.y, 1.6, 5, 0.22, WHITE, 1, 0.3); effects.pop(atlas.glow, e.x, e.y, 1.2, e.radius / 26, 0.34, tint, 1, 0.2);
    }
  }

  draw(power: PowerState, threats: readonly ThreatState[], muzzle: Point, heart: Point, alpha: number, time: number, dt: number): void {
    const { fx } = this.layers, { soft } = this.atlas;
    this.charge(power, muzzle, heart, time);
    for (const f of power.flights) this.flight(power, f, alpha, time);
    for (const t of threats) this.threat(t, alpha, time);
    let live = 0;
    for (const r of this.rays) {
      const f = r.age / 0.34, a = (1 - f) * (1 - f);
      fx.line(soft, r.x0, r.y0, r.x1, r.y1, r.wide * (1.5 - f), r.wide * (1.5 - f), r.tint, a, a);
      fx.line(soft, r.x0, r.y0, r.x1, r.y1, r.wide * 0.45 * (1 - f), r.wide * 0.45 * (1 - f), WHITE, a, a);
      r.age += dt;
      if (r.age < 0.34) this.rays[live++] = r;
    }
    this.rays.length = live;
  }

  /** An arc round the robot fills up. In the wind-up light runs into the gun and a line shows where it will go. */
  private charge(p: PowerState, muzzle: Point, heart: Point, time: number): void {
    const { marks, fx } = this.layers, { solid, soft, glow } = this.atlas, golden = (p.shots + 1) % POWER.golden === 0, tint = golden ? GOLD : SHOT[p.kind];
    const from = -Math.PI * 0.86, sweep = Math.PI * 0.72;
    arc(marks, solid, heart.x, heart.y, 88, 94, from, from + sweep, 18, 0x0d1c22, 0.55);
    if (p.charge > 0.01) arc(marks, solid, heart.x, heart.y, 88, 94, from, from + sweep * p.charge, 18, tint, p.charge < 1 ? 0.6 : 0.8 + 0.2 * Math.sin(time * 9));
    if (!p.windup || !p.to) return;
    const f = clamp(p.windup / POWER.windup, 0, 1);
    fx.sprite(glow, muzzle.x, muzzle.y, 0.4 + f * 1.3, 0.4 + f * 1.3, 0, tint, f);
    for (let i = 0; i < 6; i++) { const a = i * 1.047 + time * 3, r = 60 * (1 - f) + 6; fx.line(soft, muzzle.x + Math.cos(a) * r * 1.5, muzzle.y + Math.sin(a) * r * 1.5, muzzle.x + Math.cos(a) * r, muzzle.y + Math.sin(a) * r, 1, 5, tint, 0, f); }
    fx.line(soft, muzzle.x, muzzle.y, p.to.x, p.to.y, 4, 4, tint, 0.7 * f, 0.7 * f);
    fx.sprite(this.atlas.ring, p.to.x, p.to.y, lerp(0.9, 0.35, f), lerp(0.9, 0.35, f), 0, tint, f);
  }

  private flight(p: PowerState, f: PowerFlight, alpha: number, time: number): void {
    const { shots, trails, fx } = this.layers, { soft, glow, voltBomb, disc } = this.atlas;
    const x = lerp(f.prevX, f.x, alpha), y = lerp(f.prevY, f.y, alpha), tint = f.perfect ? GOLD : SHOT[p.kind];
    trails.line(soft, x - f.vx * 9, y - f.vy * 9, x, y, 3, 26, tint, 0, 0.9);
    fx.sprite(glow, x, y, 0.7, 0.7, 0, tint, 0.7);
    if (p.kind === 'rocket') {
      // A round bomb full of electricity. Short sparks jump round it, and a wide blast shows in its burst, not in its size.
      const k = Math.min(1.1, 0.85 + f.radius / 900), beat = this.effects.calm ? 0 : Math.floor(time * 16), r = 15 * k;
      shots.sprite(voltBomb, x, y, k, k, time * 5, WHITE, 1);
      for (let n = 0; n < 4; n++) {
        const a = n * 1.571 + beat * 2.4 + f.id, b = a + 0.9, m = (a + b) / 2 + 0.18, far = r * (1.55 + 0.25 * ((beat + n) % 3));
        const x1 = x + Math.cos(a) * r, y1 = y + Math.sin(a) * r, x2 = x + Math.cos(m) * far, y2 = y + Math.sin(m) * far, x3 = x + Math.cos(b) * r, y3 = y + Math.sin(b) * r;
        fx.line(soft, x1, y1, x2, y2, 5, 4, tint, 0.8, 0.8); fx.line(soft, x2, y2, x3, y3, 4, 5, tint, 0.8, 0.8);
        fx.line(soft, x1, y1, x2, y2, 1.8, 1.4, WHITE, 1, 1); fx.line(soft, x2, y2, x3, y3, 1.4, 1.8, WHITE, 1, 1);
      }
    } else if (p.kind === 'disc') {
      const k = f.radius / 24;
      shots.sprite(bladePic(this.atlas, f.radius * 2), x, y, k, k, time * 22, WHITE, 1);
    } else { shots.sprite(disc, x, y, 30 / disc.w, 30 / disc.w, 0, tint, 1, FILL); fx.sprite(glow, x, y, 0.45, 0.45, 0, WHITE, 1); }
  }

  private threat(t: ThreatState, alpha: number, time: number): void {
    const { foes, foeLight, ground } = this.layers, { glow, ring, soft, bomb, courier, beacon } = this.atlas;
    const x = lerp(t.prevX, t.x, alpha), y = lerp(t.prevY, t.y, alpha);
    // Integrate the lamp speed over the descent, from two changes per second to eight.
    const clock = t.kind === 'bomb' ? t.age / 60 * (2 + 3 * clamp(y / TUNING.baseLine, 0, 1)) / 6 : time;
    if (drawBit(foes, t.kind === 'courier' ? 'supply' : t.kind, x, y, clock, this.effects.calm, t.vx < 0)) return;
    if (t.kind === 'bomb') {
      const beat = 0.5 + 0.5 * Math.sin(time * (5 + y / 90));
      foeLight.line(soft, x, y - 90, x, y - 14, 4, 26, 0xff5a2a, 0, 0.8);
      foeLight.sprite(glow, x, y, 1.15 + beat * 0.3, 1.15 + beat * 0.3, 0, 0xff3b2a, 0.5 + beat * 0.4);
      foes.sprite(bomb, x, y, 1, 1, Math.sin(time * 2 + t.id) * 0.12, WHITE, 1);
      foes.sprite(ring, x, y, 0.36 + beat * 0.05, 0.36 + beat * 0.05, 0, 0xffe0d0, 0.55);
    } else if (t.kind === 'courier') {
      foeLight.line(soft, x - Math.sign(t.vx) * 70, y, x, y, 2, 16, AMBER, 0, 0.8);
      foeLight.sprite(glow, x, y, 1.1, 1.1, 0, GOLD, 0.7);
      foes.sprite(courier, x, y + Math.sin(time * 6) * 3, t.vx < 0 ? -1 : 1, 1, 0, WHITE, 1);
    } else {
      const pulse = (time * 0.5) % 1;
      ground.sprite(ring, x, y, 0.6 + pulse * 2.6, 0.6 + pulse * 2.6, 0, 0xc08bff, 0.8 * (1 - pulse));
      foeLight.sprite(glow, x, y, 1.6, 1.6, 0, 0xb070ff, 0.8);
      foes.sprite(beacon, x, y, 1, 1, 0, WHITE, 1);
    }
  }
}
