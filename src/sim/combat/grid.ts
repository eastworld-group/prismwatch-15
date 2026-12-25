import { FIELD_H, FIELD_W, type EnemyPool } from '../../contracts';
import { TUNING } from '../../data';

const CELL = 64;
const COLS = Math.ceil(FIELD_W / CELL);
const ROWS = Math.ceil(FIELD_H / CELL);

export class Grid {
  private readonly heads = new Int32Array(COLS * ROWS);
  private readonly next = new Int32Array(TUNING.maxEnemies);
  readonly matches = new Uint16Array(TUNING.maxEnemies);

  constructor(private readonly enemies: EnemyPool) { this.heads.fill(-1); }

  rebuild() {
    const e = this.enemies;
    this.heads.fill(-1);
    for (let i = 0; i < e.count; i++) {
      if (e.y[i]! < 0 || e.hp[i]! <= 0) continue;
      const cell = Math.floor(e.y[i]! / CELL) * COLS + Math.floor(e.x[i]! / CELL);
      this.next[i] = this.heads[cell]!;
      this.heads[cell] = i;
    }
  }

  // Borrow matches[0..count) until the next query. Dead slots stay linked until the end of the tick.
  circle(x: number, y: number, radius: number): number {
    const e = this.enemies;
    const left = Math.max(0, Math.floor((x - radius) / CELL));
    const right = Math.min(COLS - 1, Math.floor((x + radius) / CELL));
    const top = Math.max(0, Math.floor((y - radius) / CELL));
    const bottom = Math.min(ROWS - 1, Math.floor((y + radius) / CELL));
    let count = 0;
    for (let row = top; row <= bottom; row++) {
      for (let col = left; col <= right; col++) {
        for (let i = this.heads[row * COLS + col]!; i >= 0; i = this.next[i]!) {
          const dx = x - e.x[i]!, dy = y - e.y[i]!;
          if (dx * dx + dy * dy <= radius * radius && e.hp[i]! > 0) this.matches[count++] = i;
        }
      }
    }
    return count;
  }

  // Chain hits only need one live neighbour. Compare distances while visiting the cells,
  // without filling matches or measuring every candidate a second time.
  nearest(x: number, y: number, radius: number, excluded: Uint8Array): number {
    const e = this.enemies;
    const left = Math.max(0, Math.floor((x - radius) / CELL));
    const right = Math.min(COLS - 1, Math.floor((x + radius) / CELL));
    const top = Math.max(0, Math.floor((y - radius) / CELL));
    const bottom = Math.min(ROWS - 1, Math.floor((y + radius) / CELL));
    let best = -1, nearest = radius * radius;
    for (let row = top; row <= bottom; row++) {
      for (let col = left; col <= right; col++) {
        for (let i = this.heads[row * COLS + col]!; i >= 0; i = this.next[i]!) {
          if (excluded[i] || e.hp[i]! <= 0) continue;
          const dx = x - e.x[i]!, dy = y - e.y[i]!, distance = dx * dx + dy * dy;
          if (distance < nearest || (distance === nearest && (best < 0 || e.id[i]! < e.id[best]!))) {
            best = i;
            nearest = distance;
          }
        }
      }
    }
    return best;
  }
}
