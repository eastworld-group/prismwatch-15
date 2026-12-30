import { impactForm } from './forms';
import { AMBER, FILL, GREEN, ICE, clamp, lerp, type Painter, type Pic, settings, TINT, WHITE, WORLD } from './paint';
import { drawBit } from './pixels';
import type { Atlas } from './atlas';

export const SPARKS = 420, CHUNKS = 150, POPS = 220;

interface Spark { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; tint: number }
/** `hot` pieces burn as they fall. */
interface Chunk { shard: string; hot: boolean; pic: Pic; layer: Painter; tint: number; fall: number; x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; turn: number; spin: number }
/** A picture that grows and fades: a flash, a ring, or the white ghost of something just destroyed. */
interface Pop { aspect: number; exact: boolean; pic: Pic; layer: Painter; x: number; y: number; from: number; to: number; age: number; life: number; tint: number; alpha: number; turn: number; mode: number; hold: number }

/**
 * Every short-lived bit of light and scrap. Fixed pools: when one is full the oldest is reused,
 * so no number of explosions can slow a phone down.
 */
export class Effects {
  private readonly sparks: Spark[] = Array.from({ length: SPARKS }, () => ({ x: 0, y: 0, vx: 0, vy: 0, age: 1, life: 0, size: 0, tint: 0 }));
  private readonly chunks: Chunk[];
  private readonly pops: Pop[];
  private nextSpark = 0;
  private sparkRoom = SPARKS;
  private activeSparks = 0;
  private nextChunk = 0;
  private nextPop = 0;
  // Hold ordinary hit flashes until missiles have claimed their impacts.
  private readonly hits = Array.from({ length: 48 }, () => ({ x: 0, y: 0, target: 0, tint: 0, focused: false, claimed: false }));
  private hitCount = 0;
  private budget = 0;
  private readonly beats = Array.from({ length: 24 }, () => ({ x: 0, y: 0, age: 1, radius: 0 }));
  private beat = 0;
  private readonly splashes = Array.from({ length: 16 }, () => ({ x: 0, y: 0, radius: 0 }));
  private splashCount = 0;
  quiet = false;
  private pace = 1;
  private live = 0;
  private patches = 0;
  calm = false;

  // Count new pops immediately, including bursts arriving together between frames.
  get strength(): number {
    return 1 / (1 + Math.max(0, this.live + this.patches * 4 - 5) / 15);
  }
  /** Full explosions left this frame. After that kills get a small one, so a wiped-out swarm is not one white blur. */
  private blasts = 0;
  /** Frozen machines that may still break this frame. */
  private breaks = 0;
  /** 0 to 1: how fast things are dying. A build that runs wild throws more sparks. */
  wild = 0;

  constructor(private readonly atlas: Atlas, private readonly fx: Painter, private readonly debris: Painter, private readonly front: Painter = fx) {
    this.chunks = Array.from({ length: CHUNKS }, () => ({ shard: '', hot: false, pic: atlas.chunk, layer: debris, tint: WHITE, fall: 420, x: 0, y: 0, vx: 0, vy: 0, age: 1, life: 0, size: 0, turn: 0, spin: 0 }));
    this.pops = Array.from({ length: POPS }, () => ({ aspect: 1, exact: false, pic: atlas.glow, layer: fx, x: 0, y: 0, from: 0, to: 0, age: 1, life: 0, tint: 0, alpha: 0, turn: 0, mode: 0, hold: 0 }));
  }

  clear(): void {
    this.activeSparks = this.boom = 0;
    this.live = this.patches = this.hitCount = this.splashCount = 0;
    for (const b of this.beats) b.age = 1;
    for (const list of [this.sparks, this.chunks, this.pops]) for (const e of list) e.age = e.life = 0;
  }

  beginFrame(pace: number, patches = 0, calm = false, crowded = false): void {
    this.quiet = crowded || pace >= 3;
    // Share the remaining space across ticks received together. This only
    // limits decorative streaks, never attack rims, silhouettes or marks.
    this.sparkRoom = this.quiet ? Math.max(0, 96 - this.activeSparks) : SPARKS;
    this.hitCount = this.splashCount = 0;
    this.patches = patches; this.calm = calm;
    this.pace = pace;
    this.blasts = this.quiet ? 3 : pace < 1.5 ? 8 : 4;
    this.breaks = this.quiet ? 2 : 4;
    this.budget = this.quiet ? 3 : pace < 1.5 ? 12 : 9;
  }

  /** `hold` is the share of its life a pop stays at full strength before it fades. `wait` delays it, in seconds. */
  pop(pic: Pic, x: number, y: number, from: number, to: number, life: number, tint: number, alpha: number, hold = 0, layer: Painter = this.fx, turn = 0, mode = TINT, wait = 0, exact = false, aspect = 1): void {
    if (pic === this.atlas.smoke) return;
    const p = this.pops[this.nextPop]!;
    this.nextPop = (this.nextPop + 1) % POPS;
    if (layer === this.fx || layer === this.debris) {
      const strength = this.strength, scale = 0.52 + 0.48 * strength;
      if (!exact) { from *= scale; to *= scale; }
      if (layer === this.debris) alpha *= settings.effects;
      alpha *= (exact ? Math.max(0.5, strength) : strength) * (this.calm ? 0.36 : pic === this.atlas.glow ? 0.42 : 0.76);
      life *= 0.55 + 0.25 * strength;
    }
    if (p.age >= p.life) this.live++;
    p.aspect = aspect; p.exact = exact; p.pic = pic; p.layer = layer; p.x = x; p.y = y; p.from = from; p.to = to; p.age = -wait; p.life = life; p.tint = tint; p.alpha = alpha; p.turn = turn; p.mode = mode; p.hold = hold;
  }

  burst(x: number, y: number, count: number, speed: number, life: number, size: number, tint: number): void {
    this.jet(x, y, count, speed, life, size, tint, Math.PI, 2 * Math.PI);
  }

  /** Pick the direction once, including for a full circle. */
  jet(x: number, y: number, count: number, speed: number, life: number, size: number, tint: number, turn: number, spread: number): void {
    if (this.quiet) {
      count = Math.min(this.sparkRoom, count > 3 ? Math.ceil(count * 0.55) : count);
      if (!count) return;
      this.sparkRoom -= count;
    }
    const scale = 0.45 + this.strength * 0.55;
    size *= scale; life *= scale;
    for (let i = 0; i < count; i++) {
      const s = this.sparks[this.nextSpark]!;
      this.nextSpark = (this.nextSpark + 1) % SPARKS;
      const angle = turn + (Math.random() - 0.5) * spread, v = speed * (0.35 + Math.random() * 0.65);
      s.x = x; s.y = y; s.vx = Math.cos(angle) * v; s.vy = Math.sin(angle) * v; s.age = 0; s.life = life * (0.6 + Math.random() * 0.4); s.size = size;
      s.tint = i % 3 === 0 ? WHITE : tint;
    }
  }

  /** Splinters of glass or ice. Drawn where told, so a broken warning flies in front of everything. */
  shatter(x: number, y: number, count: number, speed: number, size: number, tint: number, layer: Painter = this.debris): void {
    const from = this.nextChunk;
    this.scrap(x, y, count, speed, size);
    for (let i = 0; i < count; i++) { const s = this.chunks[(from + i) % CHUNKS]!; s.pic = this.atlas.shard; s.tint = tint; s.layer = layer; }
  }

  /** Square sparks that match the sprites. */
  squares(x: number, y: number, count: number, speed: number, tint: number, layer: Painter = this.debris): void {
    const from = this.nextChunk;
    this.scrap(x, y, count, speed, 1);
    for (let i = 0; i < count; i++) { const s = this.chunks[(from + i) % CHUNKS]!; s.pic = this.atlas.solid; s.tint = i % 3 ? tint : WHITE; s.layer = layer; s.turn = s.spin = 0; s.size = i % 2 ? 0.35 : 0.52; }
  }

  scrap(x: number, y: number, count: number, speed: number, size: number): void {
    for (let i = 0; i < count; i++) {
      const s = this.chunks[this.nextChunk]!;
      this.nextChunk = (this.nextChunk + 1) % CHUNKS;
      s.shard = `shard-${1 + this.nextChunk % 3}`;
      s.pic = this.atlas.chunk; s.tint = WHITE; s.layer = this.debris; s.hot = false;
      const turn = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.6);
      s.x = x; s.y = y; s.vx = Math.cos(turn) * v; s.vy = Math.sin(turn) * v - speed * 0.3; s.age = 0; s.life = 0.5 + Math.random() * 0.4; s.size = size * (0.6 + Math.random() * 0.7); s.turn = turn; s.spin = (Math.random() - 0.5) * 18;
    }
  }

  hit(x: number, y: number, tint: number, focused: boolean, target = 0): void {
    if (this.hitCount >= this.hits.length) return;
    const h = this.hits[this.hitCount++]!;
    h.x = x; h.y = y; h.tint = tint; h.focused = focused; h.target = target; h.claimed = false;
  }

  private flash(x: number, y: number, tint: number, focused: boolean): void {
    if (this.calm) {
      this.pop(this.atlas.star, x, y, 0.65, 0.65, 0.16, tint, 0.8);
      return;
    }
    impactForm(this.fx, x, y, tint);
    if (this.quiet) {
      this.pop(this.atlas.star, x, y, focused ? 1.4 : 1, 0.22, 0.22, tint, 1, 0.24, this.fx, 0.34);
      return;
    }
    this.pop(this.atlas.flare, x, y, (focused ? 0.55 : 0.42) * WORLD, (focused ? 1 : 0.75) * WORLD, 0.11, tint, 1, 0.3, this.fx, Math.random() * 1.5);
    this.burst(x, y, focused ? 4 : 2, 230 * WORLD, 0.22, 3.4 * WORLD, tint);
  }

  slam(x: number, y: number, radius: number): void {
    const k = radius / 80;
    this.pop(this.atlas.ring, x, y, this.calm ? k : k * 0.3, k, 0.3, 0xffb45c, 0.5, 0.36, this.fx, 0, TINT, 0, true, 0.24);
    if (this.calm) return;
    this.pop(this.atlas.glow, x, y, k, k * 2, 0.24, 0x9a5cff, 0.8, 0.1, this.fx, 0, TINT, 0, true, 0.3);
    // The whirl falls into itself. This stays a moment longer than the hole, which is open for only 0.15 s at ×4.
    const heart = Math.min(26, Math.max(13, radius * 0.2));
    this.pop(this.atlas.disc, x, y, heart / 64, 0.04, 0.34, 0x04010a, 1, 0.45, this.debris);
    this.pop(this.atlas.ring, x, y, heart / 62, 0.04, 0.34, 0xffb45c, 1, 0.45);
    this.pop(this.atlas.whirl, x, y, Math.min(radius, 70 + radius * 0.25) / 96, 0.06, 0.34, 0xc79bff, 1, 0.2, this.fx, 0.9);
  }

  splash(x: number, y: number, radius: number, tint: number): void {
    // One rim and a soft centre leave the target visible.
    const at = this.splashes[this.splashCount++ % this.splashes.length]!;
    at.x = x; at.y = y; at.radius = radius;
    this.rim(this.atlas.ring, x, y, radius, tint, 0.29);
    if (this.calm) return;
    if (this.quiet) {
      if (this.splashCount <= 3) {
        this.pop(this.atlas.flare, x, y, 0.55, Math.min(2.6, radius / 36), 0.26, 0xffefcc, 1, 0.2, this.fx, 0.18);
        this.burst(x, y, 4, radius * 4.2, 0.29, 5 * WORLD, tint);
      }
      return;
    }
    this.pop(this.atlas.glow, x, y, radius / 92, radius / 54, 0.19, tint, 0.75, 0.1);
    this.burst(x, y, 7, radius * 4.2, 0.26, 4.5 * WORLD, tint);
  }

  /** The big missile lands: a fireball that rolls outwards and throws burning pieces. All of it stays inside the ring of its blast. */
  warhead(x: number, y: number, radius: number, tint: number, shine: number, stage: number): void {
    const { atlas } = this;
    if (this.calm || this.boom > 0) { this.splash(x, y, radius, tint); return; }
    this.boom = 0.14;
    const at = this.splashes[this.splashCount++ % this.splashes.length]!, r = Math.min(radius, 110), k = r / 48, first = Math.random() * 6.28;
    at.x = x; at.y = y; at.radius = radius;
    this.rim(atlas.ring, x, y, radius, tint, 0.4);
    this.pop(atlas.flare, x, y, k * 1.6, k * 0.5, 0.24, shine, 1, 0.3, this.fx, first);
    this.pop(atlas.glow, x, y, k * 0.5, k * 1.25, 0.42, tint, 0.95, 0.25);
    this.pop(atlas.glow, x, y, k * 0.3, k * 0.6, 0.18, WHITE, 0.9, 0.2);
    // Smoke, fire and a hot heart: the same torn burst three times, each turned and gone sooner than the one below.
    const cloud = r * 2 / atlas.blaze.w;
    this.pop(atlas.blaze, x, y, cloud * 0.5, cloud * 1.02, 0.62, stage === 5 ? 0x2a0808 : 0x4a3436, 0.62, 0.15, this.debris, first + 2.1, TINT, 0.05, true);
    this.pop(atlas.blaze, x, y, cloud * 0.34, cloud * 0.98, 0.36, tint, 1, 0.42, this.debris, first, TINT, 0, true);
    this.pop(atlas.blaze, x, y, cloud * 0.22, cloud * 0.7, 0.28, shine, 0.9, 0.35, this.fx, first + 4, TINT, 0, true);
    this.pop(atlas.blaze, x, y, cloud * 0.12, cloud * 0.4, 0.18, 0xfff8e4, 1, 0.3, this.fx, first + 1, TINT, 0, true);
    this.burst(x, y, this.quiet ? 6 + stage : 12 + stage * 2, r * 5, 0.42, 5.5 * WORLD, shine);
    const from = this.nextChunk, pieces = this.quiet ? 3 + (stage >> 1) : 5 + stage;
    this.rain(x, y, pieces, r * 2.6, 0.95);
    if (stage > 1) for (let i = 0; i < pieces; i++) this.chunks[(from + i) % CHUNKS]!.tint = tint;
  }
  /** Real seconds until the next big fireball. At ×4 they would lie on top of each other and flicker. */
  private boom = 0;

  // A splash can dim in a crowd, but its outer edge still shows what it hit.
  rim(pic: Pic, x: number, y: number, radius: number, tint: number, life: number): void {
    this.pop(pic, x, y, radius / (this.calm ? 80 : 240), radius / 80, life, tint, 0.9, 0.35, this.fx, 0, TINT, 0, true);
  }

  bounce(x: number, y: number, tint: number): void {
    if (!this.calm) this.pop(this.atlas.star, x, y, 1.8, 0.6, 0.15, 0xfff4c4, settings.effects, 0.22, this.front, 0.32);
    this.rim(this.atlas.ring, x, y, 22, tint, 0.23);
    if (!this.calm) this.burst(x, y, 3, 270, 0.28, 4, tint);
  }

  missile(x: number, y: number, target: number, queen: boolean): void {
    // The last picture can be several ticks short of contact at high speed.
    let contact = false;
    for (let i = 0; i < this.hitCount; i++) {
      const h = this.hits[i]!;
      if (h.target !== target || Math.abs(h.x - x) + Math.abs(h.y - y) > 140) continue;
      contact = true; x = h.x; y = h.y;
      if (!h.claimed) { h.claimed = true; break; }
    }
    if (queen) {
      let radius = 74, nearest = 90 * 90, cx = x, cy = y;
      for (let i = 0; i < Math.min(this.splashCount, this.splashes.length); i++) {
        const s = this.splashes[i]!, d = (s.x - x) ** 2 + (s.y - y) ** 2;
        if (d < nearest) { nearest = d; radius = s.radius; cx = s.x; cy = s.y; }
      }
      x = cx; y = cy;
      this.rim(this.atlas.shock, x, y, radius, 0xffcd67, 0.48);
      if (this.calm) return;
      if (this.quiet) {
        this.pop(this.atlas.star, x, y, 2.2, 0.45, 0.32, 0xffdf8a, 1, 0.25);
        return;
      }
      this.pop(this.atlas.disc, x, y, 0.16, radius / 110, 0.26, 0xff762d, 0.92, 0.12);
      this.pop(this.atlas.glow, x, y, 0.72, 1.6, 0.28, 0xffebad, 1, 0.18);
      this.burst(x, y, 14, 385, 0.46, 5, AMBER);
      return;
    }
    // Shots also disappear when a target is lost or a wave clears.
    if (!contact) return;
    for (const b of this.beats) {
      if (b.age >= 0.07 || (b.x - x) ** 2 + (b.y - y) ** 2 > 32 * 32) continue;
      b.radius = Math.min(39, b.radius + 4);
      return;
    }
    // Claimed missile hits share the ordinary flash budget in a crowded sky.
    if (this.quiet) {
      if (!this.budget) return;
      this.budget--;
    }
    const b = this.beats[this.beat]!;
    this.beat = (this.beat + 1) % this.beats.length;
    b.age = 0; b.x = x; b.y = y; b.radius = 17;
    if (!this.calm) impactForm(this.fx, x, y, GREEN);
  }

  private impacts(dt: number): void {
    for (let i = 0; i < this.hitCount && this.budget > 0; i++) {
      const h = this.hits[i]!;
      if (!h.claimed) { this.budget--; this.flash(h.x, h.y, h.tint, h.focused); }
    }
    this.hitCount = 0;
    for (const b of this.beats) {
      if (b.age >= 0.18) continue;
      const f = b.age / 0.18, k = b.radius / 80, a = (1 - f) * (this.calm ? 0.35 : 0.9);
      b.age += dt;
      if (this.quiet || this.calm) {
        const size = k * (this.calm ? 0.9 : 0.65 + 0.4 * f);
        this.fx.sprite(this.atlas.ring, b.x, b.y, size, size, 0, GREEN, a);
        continue;
      }
      const size = k * (0.55 + 0.55 * Math.sqrt(f));
      this.fx.sprite(this.atlas.shock, b.x, b.y, size, size, 0, 0xffab48, a);
      this.front.sprite(this.atlas.disc, b.x, b.y, k * (1 - f), k * (1 - f), 0, 0xffefac, a * settings.effects);
    }
  }

  /** What was frozen breaks like glass: a flake of frost flashes up and splinters fly off. Its usual end follows. */
  thaw(x: number, y: number, size: number): void {
    if (this.calm || --this.breaks < 0) return;
    const { atlas } = this, k = clamp(size / 24, 0.6, 1.5);
    this.pop(atlas.frost, x, y, 0.16 * k, 0.5 * k, 0.34, ICE, 0.95, 0.25, this.fx, size);
    this.pop(atlas.glow, x, y, 0.5 * k, 1.1 * k, 0.22, 0x8fdcff, 0.7, 0.2);
    this.shatter(x, y, Math.round(5 + 3 * k), 150 + size * 5, 0.75 * k, ICE);
  }

  /** `size` is the enemy's radius. The white ghost, gone in a few frames, is what makes the kill land. */
  death(x: number, y: number, size: number, elite: boolean, body: Pic, scale: number, turn: number, tint: number): void {
    const k = size / 48, { atlas } = this, busy = this.pace > 1.5;
    if (this.calm) {
      this.rim(atlas.ring, x, y, size * (elite ? 1.6 : 1.1), elite ? AMBER : tint, 0.36);
      return;
    }
    if (this.quiet) {
      // Keep the silhouette on its pixel grid. A short brass fracture follows
      // the outline, with a second, wider pulse reserved for crowned machines.
      this.pop(body, x, y, scale, scale, 0.14, 0xffdec0, 0.8, 0.38, this.debris, turn, FILL, 0, true);
      if (!elite && --this.blasts < 0) return;
      const reach = clamp(size, 12, 34);
      this.pop(atlas.star, x, y, reach / 9, 0.2, 0.26, 0xffefb6, 1, 0.15, this.fx, 0.48, TINT, 0.038);
      this.rim(atlas.shock, x, y, reach * 1.85, tint, 0.35);
      this.scrap(x, y, elite ? 5 : 2, 105 + reach * 4, 0.85);
      this.burst(x, y, elite ? 9 : 4, 190 + reach * 6, 0.38, 4, tint);
      if (elite) {
        this.pop(atlas.corona, x, y, 0.22, 0.94, 0.46, AMBER, 1, 0.32, this.fx, 0, TINT, 0.09);
        this.pop(atlas.ring, x, y, 0.26, 1.32, 0.54, 0xffe69c, 1, 0.26, this.fx, 0, TINT, 0.09, true, 0.32);
      }
      return;
    }
    this.pop(body, x, y, scale, scale * 1.12, elite ? 0.06 : 0.055, busy ? 0xffd9b0 : WHITE, busy ? 0.75 : 1, 0.5, this.debris, turn, 1);
    if (!elite && --this.blasts < 0) {
      this.pop(atlas.glow, x, y, k * 1.2, k * 2, 0.16, tint, 0.6, 0.1);
      this.burst(x, y, 3, 110 + size * 8, 0.28, 4 * WORLD, tint);
      return;
    }
    this.pop(atlas.glow, x, y, k * 1.8, k * (elite ? 4.4 : 3.1), elite ? 0.5 : 0.24, tint, 1, 0.2);
    this.pop(atlas.glow, x, y, k * 1.1, k * (elite ? 2.4 : 1.6), elite ? 0.26 : 0.13, 0xffe9c8, 1, 0.3);
    this.pop(atlas.shock, x, y, (size / 80) * 0.7, (size / 80) * (elite ? 4.2 : 2), elite ? 0.4 : 0.24, tint, elite ? 1 : 0.75);
    this.burst(x, y, elite ? 30 : Math.round(clamp(size * 0.55, 6, 16) * (1 + this.wild)), (110 + size * 11) * (1 + this.wild * 0.3), elite ? 0.6 : 0.36, (elite ? 7 : 4.8) * WORLD, tint);
    this.scrap(x, y, elite ? 18 : clamp(Math.round(size / 6), 1, 5), 70 + size * 5, 0.4 + size / 26);
    if (!elite) return;
    // The big ones come apart: a slower ring of embers, then smaller blasts that go off after the first.
    this.burst(x, y, 26, 330 * WORLD, 1, 6 * WORLD, AMBER);
    this.pop(atlas.ring, x, y, 0.3, (size / 80) * 3.4, 0.34, 0xffe9c8, 0.9, 0.1);
    this.pop(atlas.flare, x, y, 1.8 * WORLD, 3.4 * WORLD, 0.16, WHITE, 1, 0.25);
    for (let i = 0; i < 5; i++) {
      const turn2 = i * 1.257 + Math.random() * 0.8, away = size * (0.55 + Math.random() * 0.6), bx = x + Math.cos(turn2) * away, by = y + Math.sin(turn2) * away, wait = 0.05 + i * 0.055;
      this.pop(atlas.glow, bx, by, k * 0.5, k * 1.7, 0.26, i % 2 ? tint : AMBER, 1, 0.25, this.fx, 0, 0, wait);
    }
  }

  /** Coloured sparks high over the city after a win. */
  firework(x: number, y: number, tint: number): void {
    this.pop(this.atlas.glow, x, y, 0.6, 2.4, 0.4, tint, 0.9, 0.1);
    this.burst(x, y, 26, 420, 1, 5, tint);
  }

  /** A bolt reached the city. */
  sting(x: number, y: number): void {
    if (this.calm) {
      this.rim(this.atlas.ring, x, y, 24, 0xff7a4a, 0.3);
      return;
    }
    this.pop(this.atlas.glow, x, y, 0.6, 1.5, 0.3, 0xff5a3a, 1, 0.15);
    this.pop(this.atlas.flare, x, y, 0.8, 1.6, 0.16, WHITE, 0.9, 0.2);
    this.burst(x, y, 8, 220, 0.34, 3.6, 0xff7a4a);
  }

  /** A falling missile shot down: a round, bright burst with burning pieces. `height` is 1 at the top of the field and 0 at the city. The higher, the bigger. */
  airburst(x: number, y: number, size: number, height: number): void {
    const { atlas } = this, k = (size / 48) * lerp(0.8, 1.7, height), full = --this.blasts >= 0;
    if (this.quiet || this.calm) {
      this.rim(atlas.ring, x, y, k * 94, 0xffb05a, 0.38);
      if (!full || this.calm) return;
      this.pop(atlas.flare, x, y, k, k * 4, 0.22, 0xffefd0, 1, 0.25, this.fx, 0.18);
      this.rain(x, y, 3, 120 + 60 * height, 0.72);
      return;
    }
    this.pop(atlas.glow, x, y, k * 2.6, k * (full ? 6.4 : 4), 0.34, 0xffb05a, 1, 0.25);
    if (!full) return;
    this.pop(atlas.glow, x, y, k * 1.6, k * 3, 0.2, 0xfff2d2, 1, 0.35);
    this.pop(atlas.shock, x, y, k * 0.4, k * 2, 0.3, 0xffa050, 0.4, 0.1);
    this.pop(atlas.flare, x, y, k * 2.4, k * 4.6, 0.16, WHITE, 1, 0.3, this.fx, 0.4);
    this.burst(x, y, Math.round(10 + 12 * height), 190 + 190 * height, 0.5, 5 * WORLD, 0xffc46a);
    this.rain(x, y, Math.round(4 + 5 * height), 95 + 70 * height, 0.8);
  }

  /** It got through: fire and rubble thrown up from the roofs. `force` is 0 to 1. */
  impact(x: number, y: number, force: number): void {
    const { atlas, fx } = this, k = lerp(0.4, 1.05, force);
    if (this.quiet || this.calm) {
      this.pop(atlas.ring, x, y, this.calm ? k : k * 0.3, k, 0.46, 0xff7836, 1, 0.28, fx, 0, TINT, 0, true, 0.42);
      if (this.calm) return;
      this.pop(atlas.flame, x, y - 32 * k, k * 1.6, k * 0.32, 0.5, 0xffac46, 1, 0.22);
      this.jet(x, y, 7, 410 * k, 0.46, 5, AMBER, -Math.PI / 2, 1.75);
      return;
    }
    this.pop(atlas.glow, x, y, k * 2.6, k * 5.2, 0.5, 0xff6a2a, 1, 0.3);
    this.pop(atlas.glow, x, y - 6, k * 1.8, k * 3, 0.26, 0xfff0d0, 1, 0.4);
    this.pop(atlas.flare, x, y - 6, k * 2.4, k * 4.6, 0.2, WHITE, 1, 0.3);
    this.pop(atlas.shock, x, y, k * 0.25, k * 1.25, 0.3, 0xffa050, 0.5, 0.15);
    for (let i = 0; i < 5; i++) this.pop(atlas.glow, x + (Math.random() - 0.5) * 34 * k, y - 8 - i * 9 * k, k * 0.7, k * 1.5, 0.36, i % 2 ? 0xff8a3a : 0xffc05a, 1, 0.25, fx, 0, TINT, i * 0.035);
    this.jet(x, y - 4, Math.round(26 * k), 560 * k, 0.6, 6.5 * WORLD, 0xffa04a, -Math.PI / 2, 2.2);
    this.rain(x, y - 6, Math.round(13 * k), 330 * k, 1.15);
  }

  /** Burning pieces that are thrown out and then fall. */
  private rain(x: number, y: number, count: number, speed: number, size: number): void {
    const from = this.nextChunk;
    this.scrap(x, y, count, speed, size);
    for (let i = 0; i < count; i++) { const s = this.chunks[(from + i) % CHUNKS]!; s.hot = true; s.tint = 0xff9a5a; s.life += 0.5; s.vy -= speed * 0.35; }
  }

  launch(x: number, y: number, big: boolean, tint: number): void {
    this.pop(this.atlas.glow, x, y, 0.3 * WORLD, (big ? 1 : 0.5) * WORLD, 0.13, tint, 0.9, 0.2);
    if (big) { this.pop(this.atlas.flare, x, y, 0.7 * WORLD, 1.5 * WORLD, 0.12, 0xffe2b0, 1, 0.3); this.jet(x, y + 10, 7, 330 * WORLD, 0.3, 5 * WORLD, 0xff9a4a, Math.PI / 2, 1.3); }
  }

  /** `real`: the seconds on the player's own clock. What must not flicker is timed by those, however fast the game runs. */
  draw(dt: number, real = dt): void {
    this.boom -= real;
    this.impacts(dt);
    const drag = Math.exp(-4.2 * dt), slow = Math.exp(-1.8 * dt), { atlas } = this;
    this.activeSparks = 0;
    for (const s of this.sparks) {
      if (s.age >= s.life) continue;
      const f = 1 - s.age / s.life;
      s.age += dt; s.vx *= drag; s.vy *= drag; s.x += s.vx * dt; s.y += s.vy * dt;
      if (s.age < s.life) this.activeSparks++;
      // A streak along its path, never shorter than it is wide.
      const v = Math.sqrt(s.vx * s.vx + s.vy * s.vy) || 1, tail = Math.max(0.05, (s.size * 1.3) / v);
      this.fx.line(atlas.soft, s.x - s.vx * tail, s.y - s.vy * tail, s.x, s.y, s.size * 0.5 * f, s.size * f * 1.1, s.tint, 0.1, Math.min(1, f * 1.8));
    }
    for (const s of this.chunks) {
      if (s.age >= s.life) continue;
      const f = 1 - s.age / s.life;
      s.age += dt; s.vx *= slow; s.vy = s.vy * slow + s.fall * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.turn += s.spin * dt;
      const alpha = Math.min(1, f * 2.5) * (s.layer === this.debris ? settings.effects : 1);
      if (s.pic !== atlas.chunk || !drawBit(s.layer, s.shard, s.x, s.y, s.age, this.calm, s.vx < 0, alpha)) {
        s.layer.sprite(s.pic, s.x, s.y, s.size, s.size, s.turn, s.tint, alpha);
      }
      if (s.hot) { this.fx.line(atlas.soft, s.x - s.vx * 0.22, s.y - s.vy * 0.22, s.x, s.y, 1, s.size * 5, 0xff6a22, 0, Math.min(1, f * 1.6)); this.fx.sprite(atlas.spark, s.x, s.y, s.size * 0.5, s.size * 0.5, 0, 0xffb050, f); }
    }
    this.live = 0;
    // Oldest first, so newer light lies on top.
    for (let i = 0; i < POPS; i++) {
      const p = this.pops[(this.nextPop + i) % POPS]!;
      if (p.age >= p.life) continue;
      if (p.age < 0) { p.age += dt; this.live++; continue; }
      const f = p.age / p.life, t = p.exact ? Math.min(1, f * 2) : f;
      const open = 1 - (1 - t) * (1 - t) * (1 - t), size = p.from + (p.to - p.from) * open;
      const fade = f < p.hold ? 1 : 1 - (f - p.hold) / (1 - p.hold);
      p.layer.sprite(p.pic, p.x, p.y, size, size * p.aspect, p.turn, p.tint, p.alpha * fade, p.mode);
      p.age += dt;
      if (p.age < p.life) this.live++;
    }
  }
}
