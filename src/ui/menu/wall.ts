import { WALL_FAMILY, WALL_LINK } from '../../data/runSkills';
import type { TurretId } from '../../contracts';
import { TURRET_LOOKS, turretLook, turretSvg } from '../../art/turrets';
import { FAMILIES, TURRET_MAX, TURRETS } from '../../data';
import { button, h, pic } from '../game/dom';
import { ICONS } from '../game/icons';
import { still, symbol } from './sprite';
import { powerChange } from './inventory';
import { mark, stageName, turretDef, unexplained } from './logic';
import { disclosure, buyButton, introLine, keyed, levelGate, levelTrack, refundButton, type Ctx, type Screen, type Sheet } from './parts';

/** The gun as in battle: one more lamp at its foot with every step of its look. */
function art(id: TurretId, level: number, className = ''): HTMLElement {
  const el = still(`wall/${id}`, `pm-turret ${className}`, () => pic(turretSvg(id, level), `pm-turret ${className}`));
  el.style.setProperty('--lamps', String(turretLook(level)));
  return el;
}
export const turretPic = (id: TurretId, level = 1) => art(id, level);

/** Four places on the city wall, two on each side of the robot, as in battle. */
export function createWall(ctx: Ctx): Screen {
  const details = disclosure(ctx, 'All wall positions');
  let intro: ReturnType<typeof unexplained> = null;
  return {
    title: 'Wall guns',
    enter() { details.reset(); intro = unexplained(ctx.meta, 'wall'); },
    draw() {
      const { pads, affordable } = ctx.meta.info;
      const next = pads.find(p => p.opensAt !== null);
      const summary = affordable.turrets.length ? 'A gun upgrade is ready' : 'Wall guns fire automatically';
      return { body: [introLine(intro), h('h3','',summary),
        h('p','pm-dim', next ? `Win stage ${next.opensAt} to unlock another position.` : 'Tap a position to buy or upgrade a gun.'),
        wallPads(ctx, details.open), next ? details.control() : null] };
    },
  };
}

function wallPads(ctx: Ctx, showLocked = true): HTMLElement {
  const { info } = ctx.meta;
  const pads = info.pads.map(({ turret, opensAt }, i) => {
    if (!showLocked && opensAt !== null) return null;
    const level = info.turrets.find((t) => t.id === turret)?.level ?? 1, ready = opensAt === null && (turret ? info.affordable.turrets.includes(turret) : info.affordable.turrets.length > 0 || info.turrets.some((t) => t.level && t.pad === null));
    const el = keyed(button(`pm-wall-pad ${ready ? 'ready' : ''} ${opensAt === null ? '' : 'closed'}`, () => { ctx.sound('tap'); ctx.sheet(wallSheet(ctx, i)); },
      turret && opensAt === null ? art(turret, level) : opensAt === null ? pic(ICONS.skip) : symbol('lock', ICONS.padlock), h('span', '', opensAt !== null ? `Win stage ${opensAt}` : turret ? h('strong', '', turretDef(turret).name) : 'Add a gun', opensAt === null && turret ? h('span', 'pm-dim', mark(level)) : null)), `pad-${i}`);
    el.setAttribute('aria-label', opensAt !== null ? `Wall place ${i + 1}. Win ${stageName(opensAt)} to open it` : turret ? `${turretDef(turret).name}, ${mark(level)}` : `Wall place ${i + 1}, empty`);
    el.disabled = opensAt !== null;
    return el;
  });
  return h('div', 'pm-wall-pads', ...pads);
}

/** One place on the wall: every gun for it, and a page for each that shows what it grows into. */
export function wallSheet(ctx: Ctx, pad: number): Sheet {
  const { meta } = ctx;
  let open: TurretId | null = meta.info.pads[pad]!.turret;
  const show = (id: TurretId | null) => { open = id; ctx.sound(id ? 'tap' : 'back'); ctx.refresh(); ctx.guard(); };
  const buy = (id: TurretId, fresh: boolean, most = false) => {
    const from = meta.info.turrets.find((t) => t.id === id)!.level ?? 0;
    ctx.burst(`pad-${pad}`, 'turret');
    if (!ctx.act(fresh ? { kind: 'buy-turret', turret: id } : { kind: 'level-turret', turret: id, ...(most && { most }) }, fresh ? 'unlock' : 'level-up', true)) return;
    if (fresh && meta.info.pads[pad]!.turret !== id) ctx.act({ kind: 'place', pad, turret: id }, undefined, true);
    open = id;
    const { level } = meta.info.turrets.find((t) => t.id === id)!, step = turretDef(id).steps.filter((s) => s.level > from && s.level <= level!).at(-1);
    ctx.refresh();
    ctx.guard();
    if (step) ctx.moment({ size: 'thing', eyebrow: `${turretDef(id).name} ${mark(step.level)}`, title: step.text, text: 'A new look too. You will see it on the wall.', art: art(id, step.level), before: art(id, step.level - 1), button: 'Continue' });
  };

  function row(id: TurretId): HTMLElement {
    const t = meta.info.turrets.find((x) => x.id === id)!, def = turretDef(id), where = t.pad === pad ? 'Here' : t.pad !== null ? `On place ${t.pad + 1}` : t.level ? 'Not on the wall' : null;
    const el = keyed(button('pm-row-main', () => show(id), art(id, t.level ?? 1), h('span', 'pm-row-words', h('strong', 'pm-name', def.name), h('span', '', def.text), h('span', 'pm-dim', t.level ? `${mark(t.level)}. ${where}` : `Ends with: ${def.steps.at(-1)!.text.toLowerCase()}`))), `turret-${id}`);
    return h('li', `pm-row ${t.pad === pad ? 'on' : ''}`, el, t.level ? null : h('span', 'pm-row-acts', buyButton(ctx, 'Buy', def.name, t.cost!, () => buy(id, true), `buy-${id}`, 'pw-side')));
  }

  function page(id: TurretId): (HTMLElement | null)[] {
    const t = meta.info.turrets.find((x) => x.id === id)!, def = turretDef(id), level = t.level ?? 0;
    const upgrade = t.cost !== null ? buyButton(ctx, level ? 'Upgrade' : 'Buy', level ? `Upgrade ${def.name}` : def.name, t.cost, () => buy(id, !level), 'upgrade')
      : level === TURRET_MAX ? h('p', 'pm-state', pic(ICONS.check), 'Fully upgraded') : levelGate(ctx, 'upgrade');
    const far = t.most.levels > 1 ? meta.info.powerAfter({ kind: 'level-turret', turret: id, most: true }) : null;
    const fill = far === null ? null : buyButton(ctx, h('span', 'pm-max-words', h('strong', '', `Max · ${mark(level + t.most.levels)}`), h('small', '', powerChange(far - meta.info.power))),
      `Upgrade ${def.name} by ${t.most.levels} levels`, t.most.cost, () => buy(id, false, true), 'upgrade-max', 'pw-side');
    fill?.classList.add('pm-max');
    const put = level ? keyed(button('pw-plate pw-side', () => { ctx.burst(`pad-${pad}`); ctx.act({ kind: 'place', pad, turret: t.pad === pad ? null : id }, t.pad === pad ? 'back' : 'tap'); ctx.guard(); }, t.pad === pad ? 'Take off the wall' : 'Put it here'), 'put') : null;
    return [
      h('div', 'pm-wall-tools', keyed(button('pm-back', () => show(null), pic(ICONS.left), 'All wall guns'), 'back'),
        level ? h('div', 'pm-level-title', h('strong', '', mark(level)), refundButton(ctx, { turret: id }, def.name, t.refund)) : null),
      h('div', 'pm-turret-grows', ...TURRET_LOOKS.map((l) => h('span', l <= Math.max(1, level) ? 'has' : '', art(id, l), h('em', '', mark(l))))),
      h('div', 'pm-up', keyed(h('div', 'pm-change', h('span', 'pm-dim', 'Strength'), ...(level ? [h('strong', '', t.now)] : []), ...(t.cost === null || !level ? [] : [pic(ICONS.right), h('strong', 'after', t.after)]), ...(level ? [] : [h('strong', '', `up to ${t.top}`)])), 'turret'), upgrade),
      fill,
      levelTrack(level, TURRET_MAX, def.steps.map((s) => s.level)),
      h('p', 'pm-dim', h('strong', '', FAMILIES.find(f => f.id === WALL_FAMILY[id])!.name + ' cards'), ' appear more often. ',
        WALL_LINK.strength.map((v, i) => `+${Math.round((v - 1) * 100)}% ${id === 'repair-crane' ? 'healing' : 'damage'} at ${(i + 1) * 3}`).join(', ') + ' cards.'),
      h('ol', 'pm-turret-steps', ...def.steps.map((s) => h('li', level >= s.level ? 'done' : '', h('strong', '', mark(s.level)), h('span', '', s.text)))),
      put,
    ];
  }

  return {
    id: `pad-${pad}`,
    get title() { return open ? turretDef(open).name : 'Wall guns'; },
    head() {
      return { art: h('span', 'pm-node-pic', open ? art(open, meta.info.turrets.find((t) => t.id === open)!.level ?? 1) : pic(ICONS.base)), line: h('p', '', open ? turretDef(open).text : 'They fire on their own') };
    },
    draw: () => (open ? page(open) : [h('ul', 'pm-rows', ...TURRETS.map((t) => row(t.id)))]),
  };
}
