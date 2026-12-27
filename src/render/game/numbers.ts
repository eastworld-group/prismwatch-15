import { FIELD_W, type EntityId } from '../../contracts/ids';
import type { Atlas, PicName } from './atlas';
import { clamp, extent, type Painter, type Pic, WHITE, WORLD } from './paint';

const SLOTS = 6;
const LIFE = 0.5;

export interface DamageNumber { id: EntityId; x: number; y: number; amount: number; blocked: number; focused: boolean; age: number; pop: number; live: boolean }

/** How long hits on one enemy add up into one number, and how many numbers may show, at a given game pace. */
export const mergeWindow = (pace: number) => (pace < 1.5 ? 0.19 : pace < 3 ? 0.26 : 0.34);
export const numberCap = (pace: number) => (pace < 1.5 ? SLOTS : pace < 3 ? 5 : 4);

/** Damage numbers. Hits on the same enemy join into one that keeps growing for a moment. */
export class DamageNumbers {
  readonly slots: DamageNumber[] = Array.from({ length: SLOTS }, () => ({ id: 0, x: 0, y: 0, amount: 0, blocked: 0, focused: false, age: 0, pop: 0, live: false }));
  private count = 0;
  private readonly ranked = this.slots.slice();
  private readonly boxes = Array.from({ length: SLOTS }, () => ({ x: 0, y: 0, w: 0, h: 0 }));
  private shown = 0;
  private readonly digits: readonly Pic[];

  constructor(private readonly atlas: Atlas, private readonly layer: Painter,
    private readonly occupied?: (x: number, y: number, halfWidth: number, halfHeight: number) => boolean) {
    this.digits = Array.from({ length: 10 }, (_, d) => atlas[`n${d}` as PicName]!);
  }

  clear(): void {
    for (const s of this.slots) s.live = false;
    this.count = 0;
  }

  hit(id: EntityId, x: number, y: number, amount: number, focused: boolean, armoured: boolean, pace: number): void {
    const window = mergeWindow(pace);
    let free: DamageNumber | null = null, weakest: DamageNumber | null = null;
    for (const s of this.slots) {
      if (!s.live) { free ??= s; continue; }
      if (s.id === id && s.age < window) {
        s.amount += amount;
        if (armoured) s.blocked += amount;
        s.focused ||= focused;
        s.pop = 1;
        return;
      }
      if (!weakest || s.amount < weakest.amount) weakest = s;
    }
    // A large hit can displace small hits even in the same frame.
    const slot = this.count < numberCap(pace) && free ? free : weakest && weakest.amount < amount ? weakest : null;
    if (!slot) return;
    if (!slot.live) this.count++;
    slot.live = true; slot.id = id; slot.x = x; slot.y = y; slot.amount = amount; slot.blocked = armoured ? amount : 0; slot.focused = focused; slot.age = 0; slot.pop = 1;
  }

  draw(dt: number, pace = 1, busy = false): void {
    // Insertion sort into fixed scratch space. Largest totals claim space first.
    let count = 0;
    for (const s of this.slots) {
      if (!s.live) continue;
      s.age += dt; s.pop = Math.max(0, s.pop - dt * 9);
      if (s.age >= LIFE) { s.live = false; this.count--; continue; }
      let i = count++;
      while (i > 0 && this.ranked[i - 1]!.amount < s.amount) {
        this.ranked[i] = this.ranked[i - 1]!;
        i--;
      }
      this.ranked[i] = s;
    }
    this.shown = 0;
    for (let i = 0; i < count && this.shown < numberCap(pace); i++) {
      const s = this.ranked[i]!;
      if ((busy || count >= 4) && s.amount < this.ranked[0]!.amount * 0.2) break;
      const f = s.age / LIFE, rise = 1 - (1 - f) * (1 - f), grey = s.blocked > s.amount / 2;
      // A single, stable total on fast runs. Repeated hits should not pump the width.
      const pop = pace >= 3 ? 1 : 1 + s.pop * 0.18;
      const base = WORLD * (s.focused ? 1.02 : 0.86) * (grey ? 0.82 : 1);
      const size = Math.max(base, 11 / (28 * extent.pixels)) * pop * Math.min(1.18, 1 + s.amount / 800);
      const alpha = f < 0.6 ? 1 : 1 - (f - 0.6) / 0.4;
      this.write(s.amount, s.x, s.y - 19 - rise * 18, size, grey ? 0x93a3ab : s.focused ? 0xffdf7a : WHITE, alpha);
    }
  }

  private write(amount: number, x: number, y: number, size: number, tint: number, alpha: number): void {
    let n = Math.max(1, Math.round(amount));
    const unit = n >= 1e6 ? this.atlas.nm : n >= 10000 ? this.atlas.nk : null;
    if (unit) n = Math.round(n / (n >= 1e6 ? 1e6 : 1000));
    const tight = 4.4;
    let width = unit ? unit.w : tight;
    for (let k = n; k > 0; k = Math.floor(k / 10)) width += this.digits[k % 10]!.w - tight;
    const w = width * size / 2, h = this.atlas.nk.h * size / 2;
    x = clamp(x, w + 3, FIELD_W - w - 3);
    if (this.occupied?.(x, y, w, h)) return;
    for (let i = 0; i < this.shown; i++) {
      const b = this.boxes[i]!;
      if (Math.abs(x - b.x) < w + b.w + 4 && Math.abs(y - b.y) < h + b.h + 4) return;
    }
    const box = this.boxes[this.shown++]!;
    box.x = x; box.y = y; box.w = w; box.h = h;
    let at = x + (width * size) / 2;
    if (unit) { at -= (unit.w / 2) * size; this.layer.sprite(unit, at, y, size, size, 0, tint, alpha); at -= (unit.w / 2 - tight) * size; }
    for (let k = n; k > 0; k = Math.floor(k / 10)) {
      const pic = this.digits[k % 10]!;
      at -= (pic.w / 2) * size;
      this.layer.sprite(pic, at, y, size, size, 0, tint, alpha);
      at -= (pic.w / 2 - tight) * size;
    }
  }
}

/** "Wave 5", written on the sky for a moment. */
export class Banner {
  private wave = 0;
  private age = 9;

  constructor(private readonly atlas: Atlas, private readonly layer: Painter) {}

  show(wave: number): void { this.wave = wave; this.age = 0; }
  clear(): void { this.age = 9; }

  draw(dt: number): void {
    const life = 0.85, { atlas, layer } = this;
    if (this.age >= life) return;
    const t = this.age, come = Math.min(1, t / 0.16), alpha = Math.min(come, (life - t) / 0.35) * 0.92, size = 0.46;
    this.age += dt;
    const digits = String(this.wave).split('').map((d) => atlas[`b${Number(d)}`]!);
    const space = 10, width = atlas.word.w + space + digits.reduce((sum, d) => sum + d.w - 6, 0), y = 165;
    let x = 270 - (width * size) / 2;
    const reach = 32 + 68 * Math.min(1, t / 0.3);
    for (const side of [-1, 1]) layer.line(atlas.soft, 270, y + 21, 270 + side * reach, y + 21, 5, 2, 0xffc873, alpha * 0.9, 0);
    for (const pic of [atlas.word, ...digits]) {
      layer.sprite(pic, x + (pic.w * size) / 2, y, size, size, 0, pic === atlas.word ? 0xe6ddc8 : 0xffc873, alpha);
      x += (pic === atlas.word ? pic.w + space : pic.w - 6) * size;
    }
  }
}
