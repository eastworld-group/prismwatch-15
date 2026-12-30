/** Shared drawing types. No Phaser here, so everything that only fills quads can be unit tested. */

/** One picture in the atlas. `w` and `h` are its size in field units at scale 1. */
export interface Pic {
  readonly uv: { u0: number; v0: number; u1: number; v1: number };
  readonly w: number;
  readonly h: number;
  /** The texture it lies on, when that is not the atlas: a sheet of pixel sprites. */
  readonly sheet?: string;
}

/** How a tint is applied. The numbers are Phaser's tint modes. */
export const TINT = 0, FILL = 1;

/** A list of quads that is emptied and filled again every frame. Positions are field units. */
export interface Painter {
  /** How much of its light this layer shows: the player's effects setting, and calmer moments. */
  readonly strength?: number;
  sprite(pic: Pic, x: number, y: number, sx: number, sy: number, rotation: number, tint: number, alpha: number, mode?: number): void;
  /** A straight strip from one point to another. The picture's u axis runs along it. */
  line(pic: Pic, x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, tint: number, a0: number, a1: number): void;
  /** Four free corners: start left, start right, end right, end left. */
  quad(pic: Pic, ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number, tint: number, a0: number, a1: number): void;
}

/** The drawing order of the battle, back to front. Light layers add to what is under them. */
export interface Layers {
  /** Scars, patches on the field, smoke trails, and the dark of an eclipse. Behind everything that moves. */
  readonly ground: Painter;
  /** Light behind the enemies: the aim, elite glow, engines. */
  readonly under: Painter;
  /** Light: trails. Fades with the effects setting. */
  readonly trails: Painter;
  readonly shots: Painter;
  /** Light: beams, blasts, sparks. Fades with the effects setting. */
  readonly fx: Painter;
  /** Damage labels, then boss and machine bodies above weapon effects. */
  readonly bodies: Painter;
  /** Light of enemies: engines, eyes, boss fire. Never fades. */
  readonly foeLight: Painter;
  /** Enemy shots, shields and tethers, over every weapon effect. */
  readonly foes: Painter;
  /** Brackets, health bars and the wave banner. In front of the robot. */
  readonly marks: Painter;
  /** Full-screen light. */
  readonly screen: Painter;
  /** Boss warnings. Nothing is ever drawn over them. */
  readonly warn: Painter;
}

/**
 * How large everything on the field is drawn: shots, beams, sparks, numbers, wall. The field stays 540 x 960, so
 * smaller things leave more sky. Bosses, skills and blasts with a true radius do not use it.
 */
export const WORLD = 0.7;

/** What the player may turn down. Warnings and enemies ignore all of it. */
export const settings = { flashes: true, effects: 1, largeText: false, steady: false };
/** Sky above the field, in field units. Also CSS pixels per field unit. */
export const extent = { sky: 0, pixels: 1 };

export const RED = 0xff5a47, GREEN = 0x6fe08a, BLUE = 0x5ab8ff, AMBER = 0xffc873, ICE = 0xaee8ff, WHITE = 0xffffff;

/** Colours of light, by the names the sim uses. */
export const LIGHT: Readonly<Record<string, number>> = { red: RED, green: GREEN, blue: BLUE, yellow: 0xffe14d, cyan: 0x4df0ee, magenta: 0xff62dc };

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, f: number) => a + (b - a) * f;

/** A fixed number from 0 to 1 for a whole number, so shapes can look random and stay the same. */
export const noise = (n: number) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

/** Part of a ring from one angle to another, made of short strips. `inner` and `outer` are its radii. */
export function arc(on: Painter, solid: Pic, x: number, y: number, inner: number, outer: number, from: number, to: number, parts: number, tint: number, a0: number, a1 = a0): void {
  let c = Math.cos(from), s = Math.sin(from);
  for (let i = 1; i <= parts; i++) {
    const f = i / parts, t = from + (to - from) * f, c1 = Math.cos(t), s1 = Math.sin(t), g = (i - 1) / parts;
    on.quad(solid, x + c * outer, y + s * outer, x + c * inner, y + s * inner, x + c1 * inner, y + s1 * inner, x + c1 * outer, y + s1 * outer, tint, a0 + (a1 - a0) * g, a0 + (a1 - a0) * f);
    c = c1; s = s1;
  }
}
