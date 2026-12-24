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
  return (ctx: CanvasRenderingContext2D, id: WeaponId, rank: number, rock: boolean, width: number) => {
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
}
let paint: ReturnType<typeof studio> | undefined;

/** Centred on the origin in field units. One attack, independent of volley size. */
export function paintForm(c: CanvasRenderingContext2D, id: WeaponId, rank: number, rock = false, width = 0): void {
  (paint ??= studio())(c, id, rank, rock, width);
}

interface Sample { rank: number; rock: boolean; width: number }

export function paintComparison(c: CanvasRenderingContext2D, id: WeaponId, before: Sample, after: Sample): void {
  // Tall beams sit side by side. Offset wider silhouettes to keep the arrow clear.
  const tall = !projectiles[id] && id !== 'scorch-jet' && id !== 'shield-pylon';
  const width = Math.max(before.width, after.width);
  const scale = tall ? 1.1 : id === 'scorch-jet' ? 0.47 : id === 'shield-pylon' ? 0.92 :
    id === 'ray-gun' ? 1.44 : id === 'gravity-charge' ? 0.98 : id === 'sonic-horn' ? 69 / width :
    width ? Math.min(1.4, 88 / width) : 1.54;
  for (const form of [before, after]) {
    c.save();
    const side = form === before ? -1 : 1;
    c.translate(160 + side * (tall ? 90 : 76), 192 + side * (tall ? 0 : 80));
    c.scale(scale, scale);
    paintForm(c, id, form.rank, form.rock, form.width);
    c.restore();
  }
  c.save();
  if (!tall) { c.translate(160, 192); c.rotate(Math.PI / 4); c.translate(-160, -192); }
  c.strokeStyle = '#ffdb87'; c.lineWidth = 9; c.lineCap = c.lineJoin = 'round';
  c.beginPath(); c.moveTo(142, 192); c.lineTo(178, 192); c.moveTo(162, 173); c.lineTo(178, 192); c.lineTo(162, 211); c.stroke(); c.restore();
}
