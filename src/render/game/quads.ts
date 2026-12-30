import Phaser from 'phaser';
import type { Painter, Pic } from './paint';

const corners = new Float32Array(8);
const tints = new Uint32Array(8);
const options: Phaser.Types.Renderer.WebGL.RenderNodes.BatchHandlerQuadRenderOptions = { multiTexturing: true, smoothPixelArt: false };

/**
 * Thousands of atlas pictures drawn by one Phaser object. Filling it writes to fixed arrays, and drawing hands
 * them to Phaser's own quad batch, so a crowd costs neither objects nor garbage.
 */
export class QuadLayer extends Phaser.GameObjects.Image implements Painter {
  private count = 0;
  /** Multiplies the alpha of everything drawn here. */
  strength = 1;
  private readonly pics: Pic[] = [];
  private readonly at: Float32Array;
  private readonly colour: Uint32Array;
  private readonly mode: Uint32Array;

  constructor(scene: Phaser.Scene, atlas: string, private readonly capacity: number, depth: number, light: boolean) {
    super(scene, 0, 0, atlas);
    this.at = new Float32Array(capacity * 8);
    this.colour = new Uint32Array(capacity * 4);
    this.mode = new Uint32Array(capacity);
    this.setDepth(depth);
    if (light) this.setBlendMode(Phaser.BlendModes.ADD);
    scene.add.existing(this);
  }

  clear(): void {
    this.count = 0;
  }

  get used(): number {
    return this.count;
  }

  sprite(pic: Pic, x: number, y: number, sx: number, sy: number, rotation: number, tint: number, alpha: number, mode = 0): void {
    const hw = (pic.w * sx) / 2, hh = (pic.h * sy) / 2;
    if (rotation === 0) {
      this.push(pic, x - hw, y - hh, x - hw, y + hh, x + hw, y + hh, x + hw, y - hh, tint, alpha, alpha, mode);
      return;
    }
    const c = Math.cos(rotation), s = Math.sin(rotation);
    const ax = hw * c, ay = hw * s, bx = -hh * s, by = hh * c;
    this.push(pic, x - ax - bx, y - ay - by, x - ax + bx, y - ay + by, x + ax + bx, y + ay + by, x + ax - bx, y + ay - by, tint, alpha, alpha, mode);
  }

  line(pic: Pic, x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, tint: number, a0: number, a1: number): void {
    const dx = x1 - x0, dy = y1 - y0, d = Math.sqrt(dx * dx + dy * dy) || 1;
    const nx = dy / d / 2, ny = -dx / d / 2;
    this.push(pic, x0 + nx * w0, y0 + ny * w0, x0 - nx * w0, y0 - ny * w0, x1 - nx * w1, y1 - ny * w1, x1 + nx * w1, y1 + ny * w1, tint, a0, a1, 0);
  }

  quad(pic: Pic, ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number, tint: number, a0: number, a1: number, mode = 0): void {
    this.push(pic, ax, ay, bx, by, cx, cy, dx, dy, tint, a0, a1, mode);
  }

  /** Corners: top left, bottom left, bottom right, top right. `a0` is the alpha of the left side, `a1` of the right. */
  private push(pic: Pic, ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number, tint: number, a0: number, a1: number, mode: number): void {
    const n = this.count;
    if (this.strength < 1) { a0 *= this.strength; a1 *= this.strength; }
    if (n >= this.capacity || (a0 <= 0.003 && a1 <= 0.003)) return;
    this.count = n + 1;
    const p = this.at, o = n * 8;
    p[o] = ax; p[o + 1] = ay; p[o + 2] = bx; p[o + 3] = by; p[o + 4] = cx; p[o + 5] = cy; p[o + 6] = dx; p[o + 7] = dy;
    const left = ((a0 >= 1 ? 255 : a0 <= 0 ? 0 : (a0 * 255) | 0) << 24) | tint, right = ((a1 >= 1 ? 255 : a1 <= 0 ? 0 : (a1 * 255) | 0) << 24) | tint;
    const c = this.colour, q = n * 4;
    c[q] = left; c[q + 1] = left; c[q + 2] = right; c[q + 3] = right;
    this.mode[n] = mode << 24;
    this.pics[n] = pic;
  }

  /** Phaser calls this without `this`, once per camera. */
  renderWebGL(_renderer: Phaser.Renderer.WebGL.WebGLRenderer, layer: QuadLayer, context: Phaser.Renderer.WebGL.DrawingContext): void {
    const texture = layer.frame.source.glTexture, n = layer.count;
    if (!n || !texture) return;
    const batch = (layer.defaultRenderNodes as Record<string, unknown>)['BatchHandler'] as Phaser.Renderer.WebGL.RenderNodes.BatchHandlerQuad;
    const m = context.camera!.getViewMatrix(!context.useCanvas);
    const a = m.a, b = m.b, c = m.c, d = m.d, e = m.e, f = m.f;
    const { at, colour, mode, pics } = layer;
    let sheet = '', on: typeof texture | null = texture;
    for (let i = 0; i < n; i++) {
      const o = i * 8, q = i * 4, wanted = pics[i]!.sheet ?? '';
      if (wanted !== sheet) { sheet = wanted; on = sheet ? layer.scene.textures.get(sheet).source[0]?.glTexture ?? null : texture; }
      if (!on) continue;
      for (let k = 0; k < 8; k += 2) {
        const x = at[o + k]!, y = at[o + k + 1]!;
        corners[k] = a * x + c * y + e;
        corners[k + 1] = b * x + d * y + f;
      }
      tints[0] = colour[q]!; tints[1] = colour[q + 1]!; tints[2] = colour[q + 2]!; tints[3] = colour[q + 3]!;
      tints[4] = tints[5] = tints[6] = tints[7] = mode[i]!;
      batch.batchQuad(context, on, corners, pics[i]!.uv, tints, options);
    }
  }
}
