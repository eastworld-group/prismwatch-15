import type { SimEvent } from '../../contracts/events';
import { FOES } from '../../data/enemies';
import type { Atlas } from './atlas';
import type { Effects } from './effects';
import type { Enemies, EnemyView } from './enemies';
import { RADIUS, SHAPES } from './drawEnemies';
import { AMBER, ICE, TINT, WHITE, type Layers } from './paint';

/** The dome is drawn as wide as it shelters. */
export const DOME = FOES.parasol.radius;

export function foeEffect(e: Extract<SimEvent, { kind: 'foe' }>, enemies: Enemies, fx: Effects, a: Atlas): void {
  const { x, y, toX, toY, radius } = e;
  switch (e.foe) {
    case 'keg': {
      const reach = radius || RADIUS.keg * 5;
      if (fx.quiet || fx.calm) {
        fx.rim(a.ring, x, y, reach, 0xffab47, 0.48);
        break;
      }
      const size = reach / 80;
      fx.pop(a.disc, x, y, 0.1, size, 0.36, 0xff5922, 0.85);
      fx.pop(a.ring, x, y, 0.2, size, 0.5, 0xffca47, 1, 0.32);
      fx.burst(x, y, 14, 480, 0.46, 5, AMBER);
      break;
    }
    case 'blinker':
      fx.pop(a.blinker0, x, y, 0.65, 0.15, 0.4, 0xf8bcff, 0.9);
      fx.pop(a.ring, x, y, 0.36, 0.04, 0.26, 0xe890ff, 1);
      fx.pop(a.ring, toX, toY, 0.02, 0.42, 0.42, ICE, 1);
      fx.burst(toX, toY, 5, 135, 0.32, 3, 0xc59bff);
      break;
    case 'carrier':
      enemies.signal(e.foe, x, y, e.tick / 60);
      fx.jet(x, y + RADIUS.carrier * 0.8, 8, 190, 0.4, 4, AMBER, Math.PI / 2, 0.85);
      fx.pop(a.smoke, x, y + RADIUS.carrier, 0.2, 1.25, 0.6, 0xffe8cb, 0.9);
      break;
    case 'parasol':
      if (fx.calm) {
        fx.rim(a.ring, x, y, radius || DOME, 0x69ffef, 0.4);
        break;
      }
      fx.pop(a.canopy, x, y, (radius || DOME) / 80, 0.04, 0.55, 0x69ffef, 0.95);
      fx.shatter(x, y, fx.quiet ? 3 : 8, 230, 0.6, ICE);
      break;
    // The shell falls off, and the smaller one stands there.
    case 'nest-egg':
      fx.squares(x, y, 6, 170, 0xffc98a);
      fx.pop(a.ring, x, y, (radius * 1.5) / 80, radius / 80, 0.25, 0xffe2b0, 1);
      break;
    case 'spring-box':
      // It kicks off: dust under it, and a ring that stays behind.
      fx.pop(a.ring, x, y + radius, 0.08, 0.32, 0.3, AMBER, 1);
      fx.jet(x, y + radius, 6, 210, 0.35, 4, AMBER, Math.PI / 2, 1.2);
      break;
    case 'ragpicker': {
      // Crumbs run from what fell to the one that eats it.
      const dx = toX - x, dy = toY - y, life = 0.32;
      fx.jet(x, y, 5, Math.sqrt(dx * dx + dy * dy) / life * 1.15, life, 4.5, 0xffd08a, Math.atan2(dy, dx), 0.16);
      fx.pop(a.ring, toX, toY, (radius + 12) / 80, radius / 80, 0.3, 0xffb45a, 0.9, 0, undefined, 0, undefined, 0.12);
      break;
    }
    case 'pinwheel':
      fx.pop(a.swirl, x, y, 0.2, 0.55, 0.3, 0xffd86a, 1);
      fx.squares(x, y, 5, 200, 0xff8a6a);
      break;
    case 'soap-blower':
      if (x === toX && y === toY) {
        // The bubble bursts: one ring and a few drops.
        fx.pop(a.ring, x, y, (radius + 6) / 80, (radius + 16) / 80, 0.2, 0xe0f8ff, 1);
        fx.burst(x, y, 5, 150, 0.28, 3.5, 0xbfefff);
      } else {
        fx.jet(x, y, 3, 190, 0.32, 4, 0xd8f6ff, Math.atan2(toY - y, toX - x), 0.4);
        fx.pop(a.ring, toX, toY, 0.05, (radius + 6) / 80, 0.25, 0xd8f6ff, 1);
      }
      break;
  }
}

/** A broken umbrella snaps shut before the weight pulls it down. */
export class Folds {
  private readonly pieces = Array.from({ length: 12 }, () => ({ x: 0, y: 0, scale: 0, age: 1, turn: 0 }));
  private next = 0;

  clear(): void { for (const p of this.pieces) p.age = 1; }

  add(v: EnemyView, scale: number): void {
    const p = this.pieces[this.next]!;
    this.next = (this.next + 1) % this.pieces.length;
    p.x = v.x; p.y = v.y; p.turn = v.turn; p.age = 0; p.scale = scale;
  }

  draw(dt: number, a: Atlas, layers: Layers): void {
    for (const p of this.pieces) {
      if (p.age >= 1) continue;
      const t = p.age, shut = Math.min(1, t * 4);
      layers.ground.sprite(a.parasol1, p.x + 16 * t, p.y + 96 * t * t, p.scale * (1 - 0.78 * shut), p.scale * (1 + 0.2 * shut), p.turn + t * 1.7, WHITE, Math.min(1, 2 - 2 * t));
      p.age += dt / 0.56;
    }
  }
}

export function machineDeath(v: EnemyView, scale: number, fx: Effects, a: Atlas, layers: Layers, folds: Folds): boolean {
  const { x, y, size } = v;
  if (fx.calm) return false;
  const shape = SHAPES[v.shape];
  if (fx.quiet) {
    // Keep one identifying part. Returning false also gives these machines
    // the same budgeted silhouette and break-up as the rest of the wave.
    switch (shape) {
      case 'blinker': fx.pop(a.swirl, x, y, 0.48, 0.06, 0.44, 0xe79afa, 1); break;
      case 'lodestone':
        for (const side of [-1, 1]) fx.pop(a.poleArc, x + side * size, y, 0.3, 0.9, 0.36, ICE, 1, 0.25, layers.fx, side * 1.1);
        break;
      case 'carrier': fx.jet(x, y, 4, 260, 0.4, 4, AMBER, Math.PI / 2, 1.25); break;
      case 'skipper': fx.jet(x, y, 3, 240, 0.38, 4, AMBER, -1.2, 0.7); break;
    }
    return false;
  }
  switch (shape) {
    case 'keg':
      // A hot centre and two hoops inside the blast.
      fx.pop(a.shock, x, y, 0.06, size / 22, 0.34, 0xffed98, 1, 0.2);
      for (const side of [-1, 1]) fx.pop(a.ring, x, y + side * size, 0.12, 0.43, 0.32, AMBER, 1);
      break;
    case 'skipper':
      for (let i = 0; i < 3; i++) fx.pop(a.ring, x + i * 6, y - i * 15, 0.04, 0.23, 0.26, AMBER, 1, 0, layers.fx, 0, TINT, i * 0.06);
      fx.jet(x, y, 7, 220, 0.46, 4, AMBER, -1.2, 1.1);
      break;
    case 'blinker':
      fx.pop(a.swirl, x, y, 0.39, 0, 0.42, 0xe79afa, 1);
      fx.shatter(x, y, 6, 120, 0.55, ICE);
      break;
    case 'parasol':
      folds.add(v, scale);
      break;
    case 'lodestone':
      for (const side of [-1, 1]) {
        fx.pop(a.poleArc, x + side * size, y, 0.3, 1.1, 0.32, ICE, 1, 0.25, layers.fx, side * 1.1);
        fx.jet(x + side * size, y, 6, 270, 0.4, 4, ICE, side > 0 ? 0 : Math.PI, 1);
      }
      break;
    case 'carrier':
      for (const side of [-1, 1]) fx.pop(a.smoke, x + side * size, y - 8, 0.32, 1.7, 0.76, 0xe0e8ee, 1, 0.25, layers.ground, side);
      fx.scrap(x, y, 6, 170, 1);
      fx.jet(x, y, 10, 270, 0.5, 5, AMBER, Math.PI / 2, 1.6);
      break;
    default: return false;
  }
  return true;
}
