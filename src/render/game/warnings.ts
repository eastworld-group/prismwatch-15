import type { SimEvent } from '../../contracts/events';
import type { AimState, BossState, Gesture } from '../../contracts/sim';
import { TUNING } from '../../data/tuning';
import type { Atlas } from './atlas';
import type { Effects } from './effects';
import { arc, clamp, type Layers, lerp, settings, WHITE } from './paint';
import { arrow, block, blocks, hasMarks, lens, level, put, rail, ring as hoop } from './pixelMarks';
import { grid } from './pixels';
import type { Lettering } from './text';

const TOP = -Math.PI / 2, ROUND = Math.PI * 2;
/** Danger is red, and the aim's own pale blue fills it. The same for every boss. */
const DANGER = 0xff3243, URGENT = 0xff4935, FILL = 0x9fe2ff, INK = 0x05070d, SHUT = 0x93a3b8;
/** Ticks in which the real one of several marks shows itself: two flashes. */
const SHOWN = 56;

interface Mark {
  x: number; y: number; radius: number; lit: number; glow: number; full: number;
  /** 0 to 1: how far it has opened, and whether it ever was open. */
  open: number; seen: boolean; squash: number;
  /** Its way in one tick, apart from the boss's own. */
  vx: number; vy: number; fromX: number; fromY: number;
}

/** Where to aim, how much is still missing, and how long is left. Drawn over everything else. */
export class Warnings {
  private open = 0;
  private count = 0;
  /** How much of the warning has run, 0 to 1. */
  private gone = 0;
  private tick = 0;
  /** A mark is done: the picture holds its breath for a moment. */
  onDone: (() => void) | null = null;
  /** The lines of slides that ran out, falling apart. */
  private readonly lost: { path: readonly { x: number; y: number }[]; dx: number; dy: number; share: number; age: number }[] = [];
  private readonly marks: Mark[] = Array.from({ length: 6 }, () => ({ x: 0, y: 0, radius: 0, lit: 0, glow: 0, full: 0, open: 0, seen: false, squash: 0, vx: 0, vy: 0, fromX: 0, fromY: 0 }));

  constructor(private readonly atlas: Atlas, private readonly layers: Layers, private readonly effects: Effects) {}

  clear(): void { this.open = this.count = this.lost.length = 0; }

  /** The move got through. What was left of its lines breaks and falls. */
  missed(attack: BossState['attack'], dx: number, dy: number): void {
    if (!hasMarks()) return;
    if (attack?.tap) return;
    for (const m of attack?.marks ?? []) if (m.gesture === 'slide' && m.path && m.lit < m.need) this.lost.push({ path: m.path, dx, dy, share: m.lit / m.need, age: 0 });
  }

  tap(x: number, y: number): void {
    let best = Infinity, hit: Mark | undefined;
    for (let i = 0; i < this.count; i++) {
      const m = this.marks[i]!, d = Math.hypot(m.x - x, m.y - y);
      if (m.open && !m.full && d < best) { best = d; hit = m; }
    }
    if (hit) hit.squash = 1;
  }

  /** `x` and `y` are the drawn boss, `middle` its true middle. `dx` and `dy` move the marks with it, between two ticks. */
  draw(boss: BossState | null, aim: Pick<AimState, 'x' | 'y'>, x: number, y: number, radius: number, middle: number, dx: number, dy: number, time: number, dt: number, calm = false): void {
    if (boss && boss.stunned > 0) for (const spot of boss.spots) {
      if (spot.left <= 0) continue;
      const sx = spot.x + dx, sy = spot.y + dy, r = Math.max(spot.radius, 25);
      const left = clamp(spot.left / spot.total, 0, 1);
      const { warn } = this.layers, { ring, solid, glow } = this.atlas;
      const size = (r + 8) / 80;
      warn.sprite(glow, sx, sy, 1.5, 1.5, 0, 0xff692b, calm ? 0.7 : 0.72 + Math.sin(time * 9) * 0.2);
      warn.sprite(ring, sx, sy, size, size, 0, INK, 1);
      arc(warn, solid, sx, sy, r + 2, r + 7, TOP, TOP + ROUND * left, Math.ceil(27 * left), left < 0.25 ? DANGER : 0xffde78, 1);
      this.bolt(sx, sy, r, 0, 1);
    }
    this.crumble(dt);
    const attack = boss?.attack;
    if (attack?.tap) {
      this.open = 0;
      this.count = attack.tap.open ? 1 : 0;
      if (this.count) this.button(attack.tap, clamp(1 - attack.tick / attack.warnTicks, 0, 1));
      return;
    }
    if (!attack) { this.open = this.count = 0; return; }
    const fresh = this.open === 0 || attack.tick < this.tick;
    if (fresh) for (const m of this.marks) { m.squash = m.lit = m.glow = m.full = m.open = m.vx = m.vy = 0; m.seen = false; }
    this.open = dt === 0 && fresh ? 1 : Math.min(1, this.open + dt * 7);
    const { warn } = this.layers, { solid } = this.atlas, left = clamp(1 - attack.tick / attack.warnTicks, 0, 1), hurry = left < 0.34;
    this.gone = 1 - left;
    const tint = hurry ? (!calm && Math.sin(time * 26) > 0.2 ? 0xffc9a0 : URGENT) : DANGER, r = radius + 20 + (1 - this.open) * 60;
    // The clock: a ring round the boss that burns down.
    // The pixel marks carry their own closing rings, and the bar under the HUD shows it too.
    if (!hasMarks()) {
    arc(warn, solid, x, y, r - 5.5, r + 5.5, 0, ROUND, 56, INK, 0.62 * this.open);
    arc(warn, solid, x, y, r - 2.8, r + 2.8, TOP, TOP + ROUND * left, 56, tint, this.open);
    const tip = TOP + ROUND * left;
    warn.sprite(this.atlas.spark, x + Math.cos(tip) * r, y + Math.sin(tip) * r, 1.9, 1.9, 0, WHITE, this.open);
    }

    this.count = Math.min(this.marks.length, attack.marks.length);
    const ran = attack.tick - this.tick, choice = attack.rule === 'true-one', mirror = attack.rule === 'mirror', showing = choice && attack.tick < SHOWN;
    this.tick = attack.tick;
    let hint = -1;
    const next = attack.marks.findIndex(m => m.gesture === 'order' && m.lit < m.need);
    for (let i = 0; i < this.count; i++) {
      const from = attack.marks[i]!, m = this.marks[i]!, ox = from.x + dx - middle;
      m.glow = from.lit > m.lit ? 1 : Math.max(0, m.glow - dt * 6);
      if (fresh || ran < 0) { m.fromX = ox; m.fromY = from.y; }
      else if (ran > 0) { m.vx = lerp(m.vx, (ox - m.fromX) / ran, 0.3); m.vy = lerp(m.vy, (from.y - m.fromY) / ran, 0.3); m.fromX = ox; m.fromY = from.y; }
      m.x = from.x + dx; m.y = from.y + dy; m.radius = Math.max(34, from.radius * 1.15); m.lit = from.lit;
      m.squash = calm ? 0 : Math.max(0, m.squash - dt * 6);
      if (from.open && (from.gesture !== 'order' || i === next)) {
        // It opens with a bang, so the eye goes there.
        if (m.open === 0 && !fresh) { this.effects.pop(this.atlas.ring, m.x, m.y, 1.1, 0.4, 0.3, WHITE, 1, 0.3, warn); this.effects.pop(this.atlas.flare, m.x, m.y, 3.4, 1.2, 0.3, WHITE, 1, 0.2, warn); }
        m.open = dt === 0 ? 1 : Math.min(1, m.open + dt * 8); m.seen = true;
      } else m.open = 0;
      if (from.lit >= from.need) { if (m.full === 0) { this.effects.pop(this.atlas.ring, m.x, m.y, 0.3, 0.95, 0.35, FILL, 1, 0.2, warn); this.effects.shatter(m.x, m.y, 6, 240, 0.7, FILL, warn); if (dt > 0) this.onDone?.(); } m.full = dt === 0 ? 1 : Math.min(1, m.full + dt * 6); }
      else { m.full = 0; if (m.open && hint < 0) hint = i; }
    }
    // Marks that stand close together are drawn smaller, so each ring can still be read.
    for (let i = 0; i < this.count; i++) for (let k = 0; k < this.count; k++) if (k !== i) {
      const m = this.marks[i]!, o = this.marks[k]!;
      m.radius = Math.min(m.radius, Math.max(attack.marks[i]!.radius * 0.62, Math.hypot(o.x - m.x, o.y - m.y) / 2 - 1.5));
    }
    const picked = attack.focus ?? -1;
    if (picked >= 0 && picked < this.count) {
      const m = this.marks[picked]!;
      if (m.open && !m.full) {
        // A thin sight line reads even between volleys from slow weapons.
        const tx = mirror ? 2 * middle - m.x : m.x;
        warn.line(solid, TUNING.gun.x, TUNING.gun.y, tx, m.y, 2, 3, FILL, 0.12, 0.8);
        const k = (m.radius + 8) / 80;
        warn.sprite(this.atlas.ring, m.x, m.y, k, k, 0, FILL, 0.95);
        hint = picked;
      }
    }
    if (mirror && hint >= 0) this.reflect(aim, middle, this.marks[hint]!, calm ? 0 : time);
    for (let i = 0; i < this.count; i++) {
      const from = attack.marks[i]!, m = this.marks[i]!, share = clamp(from.lit / from.need, 0, 1), beat = time + (choice ? 0 : i * 0.4);
      if (from.gesture === 'slide' && from.path && from.path.length > 1 && (m.open || m.full)) {
        if (hasMarks()) this.glide(m, from.path, share, dx, dy, calm ? 0 : time);
        else this.slide(m, from.path, share, dx, dy, time, calm);
      }
      if (attack.focus !== undefined && (m.open || m.full) && !showing) {
        this.weakPoint(m, share, i === picked, hurry);
        continue;
      }
      if (showing) this.show(m, i === attack.real, calm || !settings.flashes ? SHOWN / 4 : attack.tick, tint);
      else if (!m.full && !m.open) {
        if (from.gesture === 'order') {
          const scale = m.radius / 80;
          warn.sprite(this.atlas.disc, m.x, m.y, scale * 1.2, scale * 1.2, 0, INK, this.open);
          warn.sprite(this.atlas.ring, m.x, m.y, scale, scale, 0, SHUT, this.open * 0.6);
          this.number(m, i + 1, SHUT);
        } else this.shut(m);
      } else {
        if (m.full === 0 && from.gesture === 'tap') this.arrows(m, tint, calm ? 0 : time);
        if (attack.rule === 'part' && m.full === 0) this.gauge(m, share, tint);
        else this.mark(m, share, DANGER, calm ? 0 : beat, from.gesture, i + 1);
      }
      // Twinpane keeps a readable cue at 4x and when flashes are disabled.
      if (choice && boss?.boss === 'twinpane' && i === attack.real && !m.full) {
        const lift = calm ? 0 : 7 * (1 - this.open);
        for (const side of [-1, 1]) {
          const px = m.x + side * 8, py = m.y - m.radius - 10 - lift;
          block(warn, solid, px, py, 7, INK, this.open);
          block(warn, solid, px, py, 5, 0xffdc72, this.open);
        }
      }
    }
  }

  /** Keep the machinery visible through the sight. Four ticks identify the lock. */
  private weakPoint(m: Mark, share: number, locked: boolean, hurry: boolean) {
    const { warn } = this.layers, { solid, tick } = this.atlas, { x, y } = m;
    const r = Math.max(13, m.radius), a = this.open;
    const tint = locked ? FILL : hurry ? URGENT : 0xffce60;
    if (m.full) {
      const scale = Math.min(1, r / 28);
      warn.sprite(tick, x, y, scale, scale, 0, FILL, a);
      return;
    }
    arc(warn, solid, x, y, r - 5, r + 3, 0, ROUND, 24, INK, 0.88 * a);
    arc(warn, solid, x, y, r - 3, r + 1, 0, ROUND, 24, tint, a);
    if (share > 0) arc(warn, solid, x, y, r - 5, r + 2, TOP, TOP + ROUND * share, Math.max(2, Math.ceil(24 * share)), locked ? WHITE : FILL, a);
    for (let k = 0; k < 4; k++) {
      const dx = k % 2 ? 0 : k - 1, dy = k % 2 ? k - 2 : 0;
      const end = r + (locked ? 4 : 8), start = r * (locked ? 0.48 : 0.72);
      warn.line(solid, x + dx * start, y + dy * start, x + dx * end, y + dy * end, 7, 7, INK, a, a);
      warn.line(solid, x + dx * start, y + dy * start, x + dx * end, y + dy * end, 3, 3, locked ? WHITE : tint, a, a);
    }
  }

  /** One fixed button. Only the clock and the number change, even when the hull leaps away. */
  private button(tap: NonNullable<NonNullable<BossState['attack']>['tap']>, left: number): void {
    const { warn } = this.layers, { solid, disc } = this.atlas, { x, y, radius, need, lit } = tap;
    // Keep the origin of a counter or missed blow, without copying the Auto marks each frame.
    const m = this.marks[0]!;
    m.x = x; m.y = y;
    const face = radius - 11, rim = (radius + 9) / 80;
    warn.sprite(disc, x, y, rim, rim, 0, INK, 1);
    if (left > 0) arc(warn, solid, x, y, radius - 8, radius - 2, TOP, TOP + ROUND * left,
      Math.ceil(40 * left), left < 0.34 ? URGENT : 0xffdc82, 1);
    const remaining = String(need - lit);
    if (hasMarks()) {
      put(warn, `tap${lens(face)}`, x, y);
      put(warn, remaining, x, y);
    } else {
      warn.sprite(disc, x, y, face / 80, face / 80, 0, 0xd41126, 1);
      warn.sprite(this.atlas[`big:${remaining}`]!, x, y, 0.8, 0.8, 0, WHITE, 1);
    }
    // Hollow brass sockets fill with blue, so progress also reads without colour.
    for (let j = 0; j < need; j++) {
      const px = x + (j - (need - 1) / 2) * 22, py = y + radius + 9;
      block(warn, solid, px, py, 12, INK, 1);
      block(warn, solid, px, py, 9, j < lit ? 0x70fff1 : 0xffca72, 1);
      if (j >= lit) block(warn, solid, px, py, 5, INK, 1);
    }
  }

  /** The same cracked brass head spins away on a hit. */
  bolt(x: number, y: number, radius: number, turn: number, alpha: number): void {
    const { warn } = this.layers, { solid, cell } = this.atlas, c = Math.cos(turn), s = Math.sin(turn);
    for (const [k, tint] of [[1, INK], [0.88, 0xffedac], [0.74, 0xb66325], [0.61, 0xffbb48]] as const) {
      const r = radius * k, u = r * 0.866;
      for (const side of [-1, 1]) {
        const l = side * u;
        warn.quad(solid, x + s*r, y - c*r, x - s*r, y + c*r, x + c*l - s*r/2, y + s*l + c*r/2, x + c*l + s*r/2, y + s*l - c*r/2, tint, alpha, alpha);
      }
    }
    warn.sprite(cell, x, y, radius / 29, radius / 29, turn, WHITE, alpha);
    for (const [x0, y0, x1, y1] of [[0.4, -0.74, -0.2, 0], [-0.2, 0, 0.18, 0.08], [0.18, 0.08, -0.34, 0.8], [-0.14, 0, -0.58, -0.26]] as const) {
      warn.line(solid, x + (x0*c - y0*s)*radius, y + (x0*s + y0*c)*radius, x + (x1*c - y1*s)*radius, y + (x1*s + y1*c)*radius, 5, 4, INK, alpha, alpha);
    }
  }

  private number(m: Mark, n: number, tint: number): void {
    if (hasMarks()) { put(this.layers.warn, `shut${lens(m.radius)}`, m.x, m.y, WHITE, this.open); put(this.layers.warn, String(n), m.x, m.y, tint, this.open); return; }
    const size = Math.min(1, m.radius / 40);
    this.layers.warn.sprite(this.atlas[`big:${n}`]!, m.x, m.y, size, size, 0, tint, this.open);
  }

  /** Measure the whole rail so short segments take only their share of the charge. */
  private slide(m: Mark, path: readonly { x: number; y: number }[], share: number, dx: number, dy: number, time: number, calm: boolean): void {
    const { warn } = this.layers, { solid, soft, spark, ring } = this.atlas, a = this.open;
    let length = 0;
    for (let i = 1; i < path.length; i++) length += Math.hypot(path[i]!.x - path[i-1]!.x, path[i]!.y - path[i-1]!.y);
    let left = share * length, ahead = true;
    const end = path[path.length - 1]!;
    warn.sprite(ring, end.x + dx, end.y + dy, 0.25, 0.25, 0, WHITE, a);
    for (let i = 1; i < path.length; i++) {
      const p = path[i-1]!, q = path[i]!, x = p.x + dx, y = p.y + dy, u = q.x - p.x, v = q.y - p.y, d = Math.hypot(u, v);
      if (!d) continue;
      const f = clamp(left / d, 0, 1), hx = x + u*f, hy = y + v*f;
      warn.line(solid, x, y, x + u, y + v, 23, 23, INK, a, a);
      warn.line(soft, x, y, x + u, y + v, 46, 46, DANGER, a, a);
      warn.line(solid, x, y, x + u, y + v, 7, 7, DANGER, a, a);
      if (f > 0) warn.line(solid, x, y, hx, hy, 12, 12, FILL, a, a);
      if (ahead && left <= d) {
        m.x = hx; m.y = hy;
        ahead = false;
        const lead = Math.min(d - left, 70);
        warn.line(solid, hx, hy, hx + u/d*lead, hy + v/d*lead, 9, 7, WHITE, a, a * 0.15);
        if (share < 1) this.chevron(hx, hy, u/d, v/d, 17, WHITE, a);
      }
      if (!calm) for (let j = 0; j < 5; j++) {
        const at = left - ((time * 1.8 + j / 5) % 1) * 84;
        if (at > 0 && at <= d) warn.sprite(spark, x + u/d*at, y + v/d*at + Math.sin(j*7 + time*17)*8, 1.5, 1.5, 0, WHITE, a);
      }
      left -= d;
    }
  }

  private mark(m: Mark, share: number, tint: number, time: number, gesture: Gesture, n: number): void {
    if (hasMarks()) { this.glass(m, share, time, gesture, n); return; }
    const { warn } = this.layers, { solid, disc, lock2, tick } = this.atlas, { x, y } = m, a = this.open, pulse = Math.sin(time * 7), r = m.radius * (1.25 - 0.25 * a) * (m.full > 0 ? 1 : 1.2 - 0.2 * m.open) * (1 - m.squash * 0.22);
    warn.sprite(disc, x, y, (r + 13) / 80, (r + 13) / 80, 0, INK, 0.42 * a);
    arc(warn, solid, x, y, r - 7.5, r + 2.5, 0, ROUND, 30, INK, 0.95 * a);
    if (m.full > 0) {
      const done = gesture === 'order' ? 0.52 * a : a;
      arc(warn, solid, x, y, r - 6, r + 1, 0, ROUND, 30, FILL, done);
      const size = (1.1 + (1 - m.full) * 0.8) * Math.min(1, r / 24);
      warn.sprite(tick, x, y, size, size, 0, FILL, done);
      return;
    }
    const halo = (r + 8 + pulse * 5) / 80;
    warn.sprite(this.atlas.ring, x, y, halo, halo, 0, tint, (0.76 + pulse * 0.22) * a);
    if (gesture !== 'slide') {
      const size = (r - 3) / 80;
      warn.sprite(disc, x, y, size * (1 + m.squash * 0.25), size * (1 - m.squash * 0.3), 0, 0xd41126, a);
    }
    // Pale blue runs clockwise from the top.
    if (share < 1) arc(warn, solid, x, y, r - 6, r + 1, TOP + ROUND * share, TOP + ROUND, Math.max(2, Math.round(30 * (1 - share))), tint, a);
    if (share > 0) { arc(warn, solid, x, y, r - 8.5, r + 3.5, TOP, TOP + ROUND * share, Math.max(2, Math.round(30 * share)), m.glow > 0.5 ? WHITE : FILL, a); const tip = TOP + ROUND * share; warn.sprite(this.atlas.spark, x + Math.cos(tip) * (r - 2.5), y + Math.sin(tip) * (r - 2.5), 2.1, 2.1, 0, WHITE, a); }
    if (gesture === 'order') { this.number(m, n, WHITE); return; }
    if (gesture === 'slide') return;
    if (gesture === 'hold') {
      const core = r / 30 * (0.64 + 0.6 * share + 0.06 * pulse);
      warn.sprite(this.atlas.charge, x, y, core, core, time * (1 + share), WHITE, a);
      const wave = r / 80 * (0.45 + 0.23 * pulse);
      warn.sprite(this.atlas.ring, x, y, wave, wave, 0, WHITE, a * 0.85);
      return;
    }
    // Brackets that close in and open again: point here.
    const grip = ((r + 11 + pulse * 3 - m.glow * 4) / 36), fill = m.glow > 0.3 ? FILL : WHITE;
    warn.sprite(lock2, x, y, grip, grip, 0, fill, a);
    warn.sprite(disc, x, y, 0.075 + m.glow * 0.03, 0.075 + m.glow * 0.03, 0, fill, a);
  }

  /** Not yet, or no more: small, grey and broken, with a lock on it, or a cross once the chance is gone. */
  private shut(m: Mark): void {
    if (hasMarks()) { const { warn } = this.layers, r = lens(m.radius * 0.8); put(warn, `shut${r}`, m.x, m.y, WHITE, this.open * (m.seen ? 0.6 : 0.95)); put(warn, m.seen ? 'cross' : 'lock', m.x, m.y, SHUT, this.open); return; }
    const { warn } = this.layers, { solid, disc } = this.atlas, { x, y } = m, a = this.open * (m.seen ? 0.6 : 1), r = m.radius * 0.72;
    warn.sprite(disc, x, y, (r + 9) / 80, (r + 9) / 80, 0, INK, 0.62 * a);
    for (let i = 0; i < 8; i++) arc(warn, solid, x, y, r - 4, r, (i + 0.2) * (ROUND / 8), (i + 0.75) * (ROUND / 8), 2, SHUT, a);
    if (m.seen) { for (const [w, tint] of [[8, INK], [4, SHUT]] as const) for (const s of [-1, 1]) warn.line(solid, x - 8, y - 8 * s, x + 8, y + 8 * s, w, w, tint, a, a); return; }
    arc(warn, solid, x, y - 3, 5.5, 9, Math.PI, ROUND, 8, SHUT, a);
    warn.sprite(solid, x, y + 4, 21 / 8, 15 / 8, 0, SHUT, a); warn.sprite(solid, x, y + 4, 3.6 / 8, 7 / 8, 0, INK, a);
  }

  /** The start of a choice. The real one flashes twice, with a star. The others wait in the dark. */
  private show(m: Mark, real: boolean, tick: number, tint: number): void {
    const { warn } = this.layers, { solid, disc, star } = this.atlas, { x, y, radius: r } = m, a = this.open, half = SHOWN / 2, on = real ? clamp(Math.sin(((tick % half) / half) * Math.PI) * 1.8, 0, 1) : 0;
    warn.sprite(disc, x, y, (r + 13) / 80, (r + 13) / 80, 0, INK, 0.6 * a);
    arc(warn, solid, x, y, r - 4, r + 1, 0, ROUND, 30, real ? tint : 0x6b5a58, a);
    if (!real) return;
    const big = r * (1 + 0.3 * on);
    warn.sprite(disc, x, y, big / 80, big / 80, 0, WHITE, 0.85 * on); arc(warn, solid, x, y, big, big + 9, 0, ROUND, 30, WHITE, on);
    warn.sprite(star, x, y, 1 + on * 1.4, 1 + on * 1.4, 0, on > 0.4 ? 0xc02a10 : WHITE, a);
  }

  /** A tank that fills from below, with a line at the half that already counts. */
  private gauge(m: Mark, share: number, tint: number): void {
    const { warn } = this.layers, { solid, disc, tick } = this.atlas, { x, y } = m, a = this.open, r = m.radius * (1.5 - 0.5 * a) * (1 - m.squash * 0.22), turn = Math.PI * share, half = share >= 0.5, bars = 16, level = y + r * (1 - 2 * share), line = half ? FILL : WHITE, long = r + 13;
    warn.sprite(disc, x, y, (r + 13) / 80, (r + 13) / 80, 0, INK, 0.6 * a);
    for (let i = 0; i < bars; i++) {
      const top = Math.max(level, y - r + (2 * r * i) / bars), end = y - r + (2 * r * (i + 1)) / bars, mid = (top + end) / 2;
      if (end > level) warn.sprite(solid, x, mid, Math.sqrt(Math.max(0, (r - 6) * (r - 6) - (mid - y) * (mid - y))) / 4, (end - top) / 8, 0, FILL, 0.5 * a);
    }
    arc(warn, solid, x, y, r - 7.5, r + 2.5, 0, ROUND, 34, INK, 0.95 * a);
    arc(warn, solid, x, y, r - 6, r + 1, Math.PI / 2 + turn, Math.PI * 2.5 - turn, 30, tint, a);
    if (share > 0) arc(warn, solid, x, y, r - 8.5, r + 3.5, Math.PI / 2 - turn, Math.PI / 2 + turn, 30, m.glow > 0.5 ? WHITE : FILL, a);
    for (const [w, colour] of [[7, INK], [3, line]] as const) warn.line(solid, x - long, y, x + long, y, w, w, colour, a, a);
    if (half) warn.sprite(tick, x, y - r * 0.42, 0.95, 0.95, 0, FILL, a); else warn.sprite(disc, x, y - r * 0.42, 0.075 + m.glow * 0.03, 0.075 + m.glow * 0.03, 0, WHITE, a);
  }

  /** A lens of red glass, a valve wheel, or a numbered lens. Its ring closes in as the time runs out. */
  private glass(m: Mark, share: number, time: number, gesture: Gesture, n: number): void {
    const { warn } = this.layers, { solid, glow } = this.atlas, { x, y } = m, a = this.open, r = lens(m.radius * (1 - m.squash * 0.18)), { unit } = grid, wide = r * unit;
    if (m.full > 0) { put(warn, `done${r}`, x, y, WHITE, a); put(warn, 'check', x, y, WHITE, a); return; }
    const beat = Math.sin(time * 9) > 0;
    this.layers.foeLight.sprite(glow, x, y, wide / 22, wide / 22, 0, DANGER, 0.5 * a);
    if (gesture === 'hold') {
      put(warn, `shut${r}`, x, y, WHITE, a);
      if (share > 0) level(warn, solid, x, y, r, share, FILL, 0.95 * a);
      put(warn, (share > 0 ? Math.floor(time * 8) & 1 : 0) ? `valve1${r}` : `valve0${r}`, x, y, WHITE, a);
    } else { put(warn, `tap${r}`, x, y, WHITE, a); if (m.glow > 0.4) hoop(warn, x, y, wide - 2 * unit, WHITE, a); }
    if (gesture === 'order') put(warn, String(n), x, y, WHITE, a);
    // The time that is left, as a ring that closes on the glass, and what is already done, as blocks round it.
    const left = 1 - this.gone;
    if (gesture !== 'order' || share < 1) hoop(warn, x, y, wide + 3 + left * wide * 0.9, beat || left > 0.34 ? 0xfff0d0 : URGENT, a * (0.5 + 0.5 * (1 - left)));
    if (gesture !== 'hold' && gesture !== 'slide' && share > 0) blocks(warn, solid, x, y, wide + 4 * unit, Math.round(r * 1.1), share, 2, m.glow > 0.5 ? WHITE : FILL, 0x3a4152, a);
    if (gesture === 'hold') hoop(warn, x, y, wide + (beat ? 3 : 1) * unit, share > 0 ? FILL : 0xffd08a, a);
  }

  /** The line of a slide, its knob where the finger belongs, and the ring it has to reach. */
  private glide(m: Mark, path: readonly { x: number; y: number }[], share: number, dx: number, dy: number, time: number): void {
    const { warn } = this.layers, { solid } = this.atlas, a = this.open, end = path[path.length - 1]!;
    let length = 0;
    for (let i = 1; i < path.length; i++) length += Math.hypot(path[i]!.x - path[i - 1]!.x, path[i]!.y - path[i - 1]!.y);
    rail(warn, solid, path, dx, dy, share, time, 0, a);
    hoop(warn, end.x + dx, end.y + dy, 21 * grid.unit, INK, a); hoop(warn, end.x + dx, end.y + dy, 19 * grid.unit, share >= 1 ? FILL : Math.sin(time * 9) > 0 ? WHITE : 0xffe9a0, a);
    // A circular crank has no visible end. Guide the first turn with a moving lead.
    const start = path[0]!;
    const loop = path.length > 3 && Math.hypot(end.x - start.x, end.y - start.y) < 4;
    const lead = Math.min(length - 1, share * length + 28 + (time * 60) % 30);
    const at = Math.min(share, 1) * length;
    let gone = 0;
    for (let i = 1; i < path.length; i++) {
      const p = path[i - 1]!, q = path[i]!, d = Math.hypot(q.x - p.x, q.y - p.y);
      if (!d) continue;
      const ux = (q.x - p.x) / d, uy = (q.y - p.y) / d;
      if (at >= gone && at <= gone + d) { m.x = p.x + ux * (at - gone) + dx; m.y = p.y + uy * (at - gone) + dy; }
      if (loop && share < 1 && lead >= gone && lead < gone + d) {
        arrow(warn, solid, p.x + dx + ux * (lead - gone), p.y + dy + uy * (lead - gone), ux, uy, 5, 0xffdc72, a);
      }
      for (let s = 50 + ((time * 70) % 46); s < length - 24; s += 46) { const f = s - gone; if (s > at + 34 && f >= 0 && f < d) arrow(warn, solid, p.x + ux * f + dx, p.y + uy * f + dy, ux, uy, 4, WHITE, a); }
      gone += d;
    }
  }

  private crumble(dt: number): void {
    for (const l of this.lost) { l.age += dt * 2.2; if (l.age < 1) rail(this.layers.warn, this.atlas.solid, l.path, l.dx, l.dy, l.share, 0, l.age, 1 - l.age); }
    while (this.lost.length && this.lost[0]!.age >= 1) this.lost.shift();
  }

  private chevron(x: number, y: number, dx: number, dy: number, size: number, tint: number, alpha: number): void {
    const { solid } = this.atlas, { warn } = this.layers;
    if (hasMarks()) { arrow(warn, solid, x, y, dx, dy, Math.max(3, Math.round(size / 3)), tint, alpha); return; }
    for (const [w, colour] of [[size * 0.75 + 3, INK], [size * 0.42, tint]] as const) for (const s of [-1, 1]) warn.line(solid, x - dx * size * 0.55 - dy * s * size * 0.85, y - dy * size * 0.55 + dx * s * size * 0.85, x + dx * size * 0.4, y + dy * size * 0.4, w, w, colour, alpha, alpha);
  }

  /** The way a moving mark goes. Not where the next mark already stands. */
  private arrows(m: Mark, tint: number, time: number): void {
    const v = Math.hypot(m.vx, m.vy);
    if (v < 0.12) return;
    const dx = m.vx / v, dy = m.vy / v, far = m.radius + 34;
    for (let i = 0; i < this.count; i++) { const o = this.marks[i]!; if (o !== m && Math.hypot(o.x - m.x - dx * far, o.y - m.y - dy * far) < o.radius + 16) return; }
    for (let i = 0; i < 3; i++) { const f = (time * 0.9 + i / 3) % 1, d = m.radius + 16 + f * 40; this.chevron(m.x + dx * d, m.y + dy * d, dx, dy, 9, tint, this.open * Math.sin(f * Math.PI)); }
  }

  /** The same gun the other way round. Its dotted line has to reach the mark. */
  private reflect(aim: Pick<AimState, 'x' | 'y'>, middle: number, m: Mark, time: number): void {
    const { warn } = this.layers, { disc, ghost, solid } = this.atlas, { gun } = TUNING, a = this.open, x = 2 * middle - gun.x, wx = gun.x - aim.x, wy = aim.y - gun.y, long = Math.hypot(wx, wy) || 1, dx = wx / long, dy = Math.min(-0.17, wy / long);
    const end = Math.min(1100, (m.y - gun.y) / dy), hx = x + dx * end, hy = gun.y + dy * end, off = (m.x - x) * dy - (m.y - gun.y) * dx, hit = Math.abs(off) <= m.radius, tint = hit ? FILL : WHITE;
    for (let d = 66 + ((time * 70) % 24); d < end - 12; d += 24) { warn.sprite(disc, x + dx * d, gun.y + dy * d, 0.105, 0.105, 0, INK, 0.95 * a); warn.sprite(disc, x + dx * d, gun.y + dy * d, 0.066, 0.066, 0, tint, a); }
    warn.sprite(ghost, x, gun.y - 6, 0.72, 0.72, Math.atan2(dx, -dy), WHITE, 0.8 * a);
    arc(warn, solid, hx, hy, 6, 16, 0, ROUND, 18, INK, 0.9 * a); arc(warn, solid, hx, hy, 8.5, 13.5, 0, ROUND, 18, tint, a);
  }

  /** Where the marks of the last warning were. */
  places(): readonly { readonly x: number; readonly y: number }[] { return this.marks.slice(0, this.count); }

  /** The middle of the marks of the last warning, or null. */
  centre(): { x: number; y: number } | null {
    if (!this.count) return null;
    let x = 0, y = 0;
    for (let i = 0; i < this.count; i++) { x += this.marks[i]!.x; y += this.marks[i]!.y; }
    return { x: x / this.count, y: y / this.count };
  }
}

/** One loud word at a time, slammed onto the sky. */
export class Shout {
  private text = '';
  private tint = WHITE;
  private y = 0;
  private age = 9;
  private life = 1;

  constructor(private readonly atlas: Atlas, private readonly layers: Layers, private readonly words: Lettering) {}

  clear(): void { this.age = 9; }
  say(text: string, y: number, tint: number, life = 1.1): void { this.text = text; this.y = y; this.tint = tint; this.age = 0; this.life = life; }

  draw(dt: number): void {
    if (this.age >= this.life) return;
    if (this.text !== 'DESTROYED' && this.text !== 'GOT AWAY') {
      this.age += dt;
      const a = clamp((this.life - this.age) / 0.15, 0, 1);
      this.words.write(this.layers.warn, this.text, 270, 598, 0.48, this.tint, a);
      return;
    }
    const { warn } = this.layers, t = this.age, slam = clamp(t / 0.12, 0, 1), fit = Math.min(1.3, 470 / this.words.width(this.text, 1)), size = fit * lerp(Math.min(2.1, 540 / (this.words.width(this.text, 1) * fit)), 1, slam * slam) * (1 + 0.04 * Math.max(0, 1 - t / 0.3)), alpha = Math.min(slam, (this.life - t) / 0.25);
    this.age += dt;
    warn.line(this.atlas.soft, 270 - 290 * slam, this.y, 270, this.y, 76, 84, INK, 0, 0.8 * alpha); warn.line(this.atlas.soft, 270, this.y, 270 + 290 * slam, this.y, 84, 76, INK, 0.8 * alpha, 0);
    this.words.write(warn, this.text, 270, this.y, size, this.tint, alpha);
  }
}

const STEPS = [0xffe077, 0x6fffee, 0xff8fe1] as const;

/** Tap numbers stay above the hull, separate from the ordinary gun damage. */
export class TapFeedback {
  private readonly hits = Array.from({ length: 12 }, () => ({ age: 1, x: 0, y: 0, side: 1, label: '', bolt: false }));
  private next = 0;
  private bounce = 0;
  private colour = WHITE;
  private count = 0;
  private fade = 0;

  constructor(private readonly warnings: Warnings, private readonly words: Lettering) {}

  clear(): void {
    for (const h of this.hits) h.age = 1;
    this.count = this.bounce = this.fade = 0;
    this.colour = WHITE;
  }

  tap(e: Extract<SimEvent, { kind: 'boss-tap' }>): void {
    if (e.combo <= 1) this.colour = WHITE;
    this.count = e.combo;
    this.bounce = this.fade = 1;
    const h = this.hits[this.next]!;
    this.next = (this.next + 1) % this.hits.length;
    h.age = 0; h.x = e.x; h.y = e.y; h.side = this.next % 2 ? 1 : -1;
    h.bolt = e.on === 'spot';
    h.label = e.amount >= 10000 ? Math.round(e.amount / 1000) + 'K' : String(Math.round(e.amount));
    if (!h.bolt) this.warnings.tap(e.x, e.y);
  }

  prize(step: 0 | 1 | 2): number { return this.colour = STEPS[step]; }

  draw(on: Layers['warn'], combo: BossState['combo'] | undefined, x: number, y: number, dt: number, calm: boolean): void {
    for (const h of this.hits) {
      if (h.age >= 0.8) continue;
      const t = h.age;
      h.age += dt;
      if (h.bolt) this.warnings.bolt(h.x + h.side * t * 175, h.y - 270 * t + 720 * t * t, 20 - t * 10, h.side * t * 11, clamp((0.8 - t) * 4, 0, 1));
      if (t > 0.48) continue;
      const size = 0.43 + (calm ? 0 : 0.08 * Math.max(0, 1 - t * 6)), width = this.words.width(h.label, size) / 2;
      this.words.write(on, h.label, clamp(h.x + h.side * (20 + t * 90), width + 4, 536 - width), Math.max(140, h.y - 42 - t * 105), size, 0xffed9a, Math.min(1, (0.48 - t) * 6));
    }
    if (combo && combo.left > 0) { this.fade = 1; this.count = combo.count; }
    else this.fade = Math.max(0, this.fade - dt * 5);
    this.bounce = Math.max(0, this.bounce - dt * 5);
    if (!this.fade || !this.count) { this.colour = WHITE; return; }
    const kick = calm ? 0 : this.bounce, size = 0.43 + kick * 0.09 + Math.min(20, this.count) * 0.004;
    const jitter = settings.shake ? kick * 4 * Math.sin(kick * 16) : 0;
    const label = String(this.count), width = this.words.width(label, size);
    const at = clamp(x + jitter, 34 + width / 2, 514 - width / 2);
    this.words.write(on, 'X', at - width / 2 - 12, y + 5, size * 0.64, this.colour, this.fade);
    this.words.write(on, label, at, y, size, this.colour, this.fade);
  }
}
