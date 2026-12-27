import { FINISH, WeaponLight } from './finish';
import { drawMuzzle, shot } from './muzzle';
import { SIGNATURES } from '../../data/signatures';
import { SLOTS, type GunBuild, type ItemTier, type SetId, type WeaponId } from '../../contracts/ids';
import type { Form, HeroRank, Outfit } from '../../contracts/view';
import { carried, GUN_AT, gunWeapon, SET_DEFS } from '../../data/items';
import { formArt } from './atlas';
import type { Spec } from './canvas';
import { type Painter, type Layers, WHITE } from './paint';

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
  return { sample };
}
let paint: ReturnType<typeof studio> | undefined;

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
