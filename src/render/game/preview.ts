import { FINISH, WeaponLight } from './finish';
import { drawMuzzle, shot } from './muzzle';
import { SIGNATURES } from '../../data/signatures';
import { SLOTS, type GunBuild, type ItemTier, type SetId, type WeaponId } from '../../contracts/ids';
import type { Form, HeroRank, Outfit } from '../../contracts/view';
import { carried, GUN_AT, gunWeapon, SET_DEFS } from '../../data/items';
import { PROJECTILE_KINDS, type ProjectileKind } from '../../contracts/sim';
import { WEAPONS } from '../../data/weapons';
import { formArt } from './atlas';
import type { Spec } from './canvas';
import { formsFor } from './forms';
import { type Painter, type Layers, GREEN, WHITE } from './paint';
import { Shots } from './shots';
import { Beams } from './beams';
import type { Enemies } from './enemies';
import { TUNING } from '../../data/tuning';

const setOf = (letter?: string): SetId | null => SET_DEFS.find(s => s.id[0] === letter)?.id ?? null;

/** The same six slots and full-set shorthand as tools/outfits.mjs. `build=2`: which weapon of its set the gun is. */
export function previewOutfit(query: URLSearchParams): Outfit {
  const codes = query.get('items')?.match(/[rjnhibc][1-9]|0/g) ?? [];
  const items = Object.fromEntries(SLOTS.map((slot, i) => {
    const code = codes[codes.length === 1 ? 0 : i], set = setOf(code?.[0]);
    return [slot, set && code ? { set, tier: Number(code[1]) as ItemTier } : null];
  })) as Outfit['items'];
  const robot = items.gun?.set ?? null, build = robot && (Number(query.get('build')) || 0) as GunBuild;
  const [name, level = '1'] = (query.get('partner') ?? '').split(':'), set = SET_DEFS.find(s => s.id === name)?.id;
  const partner = set && /^[1-5]$/.test(level) ? { set, rank: Number(level) as HeroRank } : null;
  const form = Math.min(9, Math.max(1, Number(query.get('form')) || 1)) as Form;
  return { form, robot, build, items, weapons: carried(items.gun && { ...items.gun, build: build! }, items.pack?.set ?? null), partner };
}

export function previewLoadout(outfit: Outfit, loadout: WeaponId[]) {
  for (const w of outfit.weapons) if (w && !loadout.includes(w)) loadout.push(w);
  if (outfit.partner) {
    const extra = SET_DEFS.find(s => s.id === outfit.partner!.set)!.weapons.find(w => !loadout.includes(w));
    if (extra) loadout.push(extra);
  }
  return loadout.slice(1).map(weapon => ({
    weapon, rank: weapon === outfit.weapons[1] && (outfit.items.gun?.tier ?? 0) >= GUN_AT.headStart ? 2 : 1,
  }));
}

export const previewMain = ({ robot, build }: Outfit): WeaponId => robot ? gunWeapon(robot, build!) : 'popgun';

const projectiles: Partial<Record<WeaponId, ProjectileKind>> = {
  'seeker-missiles': 'missile', 'siege-rocket': 'rocket', 'buzz-blade': 'blade', popgun: 'slug',
  'ray-gun': 'ring', 'sonic-horn': 'wave', 'gravity-charge': 'charge',
};
const css = (tint: number) => '#' + tint.toString(16).padStart(6, '0');

/** Only used while making a card. The battle still writes straight to quad buffers. */
function studio() {
  let c: CanvasRenderingContext2D;
  const a = formArt(), stamp = document.createElement('canvas'), ink = stamp.getContext('2d')!;
  function painter(light: boolean): Painter {
    return {
      sprite(pic, x, y, sx, sy, turn, tint, alpha) {
        const spec = pic as unknown as Spec;
        stamp.width = spec.w * 2; stamp.height = spec.h * 2;
        ink.setTransform(2, 0, 0, 2, spec.w, spec.h);
        spec.draw(ink, 2);
        if (tint !== WHITE) {
          ink.resetTransform(); ink.globalCompositeOperation = 'source-in'; ink.fillStyle = css(tint);
          ink.fillRect(0, 0, stamp.width, stamp.height);
        }
        c.save(); c.translate(x, y); c.rotate(turn); c.scale(sx, sy);
        c.globalCompositeOperation = light ? 'lighter' : 'source-over'; c.globalAlpha = alpha;
        c.drawImage(stamp, -spec.w / 2, -spec.h / 2, spec.w, spec.h); c.restore();
      },
      line(_, x, y, tx, ty, w, end, tint, alpha, last) {
        const d = Math.hypot(tx - x, ty - y);
        c.save(); c.translate(x, y); c.rotate(Math.atan2(ty - y, tx - x));
        c.globalCompositeOperation = 'lighter';
        const fill = c.createLinearGradient(0, -Math.max(w, end) / 2, 0, Math.max(w, end) / 2);
        fill.addColorStop(0, css(tint) + '00'); fill.addColorStop(0.5, css(tint)); fill.addColorStop(1, css(tint) + '00');
        c.fillStyle = fill; c.globalAlpha = (alpha + last) / 2;
        c.beginPath(); c.moveTo(0, -w / 2); c.lineTo(d, -end / 2); c.lineTo(d, end / 2); c.lineTo(0, w / 2); c.fill(); c.restore();
      },
      quad(_, ax, ay, bx, by, cx, cy, dx, dy, tint, alpha, last) {
        c.save(); c.globalCompositeOperation = 'lighter';
        const g = c.createLinearGradient((ax + bx) / 2, (ay + by) / 2, (cx + dx) / 2, (cy + dy) / 2);
        const rgb = css(tint);
        g.addColorStop(0, rgb + Math.round(alpha * 255).toString(16).padStart(2, '0'));
        g.addColorStop(1, rgb + Math.round(last * 255).toString(16).padStart(2, '0'));
        c.fillStyle = g;
        c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.lineTo(cx, cy); c.lineTo(dx, dy); c.fill(); c.restore();
      },
    };
  }
  const fx = painter(true), layers = { fx, shots: painter(false), trails: fx } as Layers;
  const shots = new Shots(a, layers), forms = formsFor(a, layers);
  const beams = new Beams(a, layers, { burst() {} });
  const target = { x: TUNING.gun.x, y: TUNING.gun.y - 256 };
  const enemies = { find: () => target } as unknown as Enemies;
  const form = (ctx: CanvasRenderingContext2D, id: WeaponId, rank: number, rock: boolean, width: number) => {
    c = ctx;
    shots.clear();
    const stats = WEAPONS.find(w => w.id === id)!.ranks[rank - 1]!.stats;
    const kind = rock ? 'boulder' : projectiles[id];
    forms.begin(0, false, false);
    if (id === 'shield-pylon') forms.wall(rank, 0, 30, 1);
    else if (id === 'scorch-jet' || id === 'cryo-beam' || id === 'lance-laser') {
      beams.clear();
      beams.half = Math.acos(stats['cone'] ?? 1);
      c.save(); c.translate(-TUNING.gun.x, (id === 'scorch-jet' ? 165 : 128) - TUNING.gun.y);
      beams.draw([{ weapon: id, rank, targets: [1], cooldown: 0, ramp: 0.44, end: null }], enemies, TUNING.gun, 0.24, 0.24);
      c.restore();
    } else if (!kind) forms.beam(id, rank, 0, 128, 0, -128, 0.24, 1, id !== 'rail-driver', id === 'arc-coil' ? GREEN : 0);
    else {
      const f = (v: number) => Float64Array.of(v), y = kind === 'wave' ? -24 : kind === 'ring' || kind === 'charge' ? 0 : -28;
      const size = kind === 'ring' ? 46 : width || stats['width'] || 0;
      forms.sizeFrom({ weapons: [{ weapon: id, rank }] });
      if (kind === 'rocket') shots.splash = stats['splash']!;
      if (kind === 'charge') shots.gravity = stats['splash']!;
      const pool = { source: Uint16Array.of(0), count: 1, capacity: 1, kind: Uint16Array.of(PROJECTILE_KINDS.indexOf(kind)), id: Uint32Array.of(1),
        x: f(0), y: f(y), prevX: f(0), prevY: f(y), vx: f(0), vy: f(-42), target: Uint32Array.of(0), damage: f(1), size: f(size) };
      // Give the sample a short history so rank one also shows its exhaust.
      if (kind === 'rocket' || kind === 'missile' || kind === 'slug') {
        c.save(); c.beginPath(); c.rect(0, 0, 0, 0); c.clip();
        for (let i = 8; i > 0; i--) {
          pool.y[0] = pool.prevY[0] = y + 10 * i;
          shots.draw(pool, 1, 0.02, () => {});
        }
        c.restore(); pool.y[0] = pool.prevY[0] = y;
      }
      shots.draw(pool, 1, 0.24, () => {});
    }
  };
  // The same three exposures can be layered for a reveal or printed
  // together on a comparison sheet. Paint once, no animation loop.
  const light = new WeaponLight(a, layers);
  function sample(ctx: CanvasRenderingContext2D, robot: SetId, gunBuild: GunBuild, gunTier: ItemTier, phase: 'flash' | 'trail' | 'hit') {
    c = ctx;
    const gun = { robot, gunBuild, gunTier };
    light.clear();
    light.begin(gun, [], 1, .6, false, false, false);
    const tint = SIGNATURES[robot].tint, look = FINISH[gunTier];
    if (phase === 'flash') {
      light.aura(fx, 80, 231, 80, 218, 1);
      light.flash(80, 218, 0, .04);
      drawMuzzle(layers.shots, a, gun, 80, 218, 0, .04, .6, false);
    } else if (phase === 'trail') {
      fx.line(a.soft, 80, 198, 80, 106, 1, 4, tint, .18, look.light);
      light.trail(80, 106, 0, 100);
      ctx.save();
      ctx.translate(80, 105);
      const size = .55 + look.light * .51;
      ctx.scale(size, size);
      shot(fx, a, robot, gunBuild, 0, 0, 0, .6, .38 + .62 * look.light);
      ctx.restore();
    } else {
      light.hit(80, 52, undefined, .4);
      light.drawHits(0);
    }
  }
  return { form, sample };
}
let paint: ReturnType<typeof studio> | undefined;

/** Centred on the origin in field units. One attack, independent of volley size. */
export function paintForm(c: CanvasRenderingContext2D, id: WeaponId, rank: number, rock = false, width = 0): void {
  (paint ??= studio()).form(c, id, rank, rock, width);
}

export function finishSample(robot: SetId, build: GunBuild, tier: ItemTier) {
  const strip = document.createElement('span');
  strip.className = 'pm-shot-sample';
  strip.setAttribute('aria-hidden', 'true');
  for (const phase of ['flash', 'trail', 'hit'] as const) {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 560;
    canvas.className = 'pm-sample-' + phase;
    const ctx = canvas.getContext?.('2d');
    if (ctx) {
      ctx.scale(2, 2);
      (paint ??= studio()).sample(ctx, robot, build, tier, phase);
    }
    strip.append(canvas);
  }
  return strip;
}

interface Sample { rank: number; rock: boolean; width: number }

const mix = (a: number, b: number, f: number) => '#' + [16, 8, 0].map(k => Math.round((a >> k & 255) * (1 - f) + (b >> k & 255) * f).toString(16).padStart(2, '0')).join('');

/** The ground of the painted cards: big pixels in the colour of the family, bright in the middle, with slanted streaks. */
function ground(c: CanvasRenderingContext2D, colour: number): void {
  const cell = 8, dark = 0x0a1218;
  for (let y = 0; y < 50; y++) for (let x = 0; x < 32; x++) {
    const far = Math.hypot((x - 17) / 20, (y - 23) / 31), rough = ((x * 7 + y * 13) % 5 - 2) * 0.012;
    const step = Math.max(0, Math.min(4, Math.floor((1.12 - far + rough) * 4.4)));
    c.fillStyle = mix(dark, colour, [0.14, 0.24, 0.35, 0.46, 0.56][step]!);
    c.fillRect(x * cell, y * cell, cell, cell);
  }
  c.fillStyle = mix(dark, colour, 0.8);
  for (const [x, y, n] of [[3, 9, 4], [25, 6, 5], [27, 29, 4], [10, 44, 4], [23, 45, 3], [12, 4, 3]] as const) {
    for (let i = 0; i < n; i++) c.fillRect((x + i) * cell, (y - i) * cell, cell, cell);
  }
}

/** What he fires after the upgrade, large. What he fires now stands small beside it. */
export function paintComparison(c: CanvasRenderingContext2D, id: WeaponId, before: Sample, after: Sample, colour = 0x8a78c8): void {
  ground(c, colour);
  c.save();
  c.translate(-22, 22); c.scale(0.87, 0.87);
  const tall = !projectiles[id] && id !== 'scorch-jet' && id !== 'shield-pylon';
  const width = Math.max(before.width, after.width);
  const scale = tall ? 1.28 : id === 'scorch-jet' ? 0.78 : id === 'shield-pylon' ? 1.45 :
    id === 'ray-gun' ? 2.2 : id === 'gravity-charge' ? 1.5 : id === 'sonic-horn' ? 115 / width :
    id === 'popgun' ? 3.4 : width ? Math.min(1.95, 150 / width) : 2.5;
  for (const form of [before, after]) {
    const big = form === after, k = big ? scale : scale * 0.5;
    c.save();
    if (tall) c.translate(big ? 200 : 58, big ? 192 : 252); else c.translate(big ? 196 : 58, big ? 160 : 292);
    c.scale(k, k);
    if (!big) c.globalAlpha = 0.8;
    // The popgun shows its real shots, one beside the other.
    const shots = id === 'popgun' && form.rank < 4 ? WEAPONS.find(w => w.id === id)!.ranks[form.rank - 1]!.stats['count']! : 1;
    for (let i = 0; i < shots; i++) {
      c.save(); c.translate((i - (shots - 1) / 2) * 25, shots > 1 && i ? 7 : 0);
      paintForm(c, id, id === 'popgun' && form.rank < 3 ? 1 : form.rank, form.rock, form.width);
      c.restore();
    }
    c.restore();
  }
  // A small golden arrow in the same big pixels: up.
  c.fillStyle = '#2a1608'; for (const [x, y, w, h] of [[2, 25, 9, 2], [3, 24, 7, 1], [4, 23, 5, 1], [5, 22, 3, 1], [4, 26, 5, 5]] as const) c.fillRect(x * 8, y * 8 - 44, w * 8, h * 8);
  c.fillStyle = '#ffd36b'; for (const [x, y, w, h] of [[3, 25, 7, 1], [4, 24, 5, 1], [5, 23, 3, 1], [5, 26, 3, 4]] as const) c.fillRect(x * 8, y * 8 - 44, w * 8, h * 8);
  c.restore();
}
