import { visibleGear } from '../../art/equipment';
import { atmosphere } from './atmosphere';
import { greet } from './pixelRusty';
import { worldOf } from '../../art/pixel/looks';
import { wardrobeKey } from '../../art/pixel/wardrobe';
import { outfitKey } from '../../art/registry';
import { chosenGoal } from '../../data/goal';
import { button, h, pic } from '../game/dom';
import { ICONS } from '../game/icons';
import { flying, living, pointsRight } from './art';
import { goalSheet } from './goal';
import { goalView, kitName, setDef, suggestion, tierOf } from './inventory';
import { mustChoose, patrolOffer, stageLook, unseenGuns } from './logic';
import { FLOAT_MS, amount, goalBar, keyed, replay, type Ctx, type Screen } from './parts';
import { sky, type Stages } from './stage';

const svg = (box: string, inner: string, fit = '') => `<svg viewBox="${box}" ${fit} focusable="false">${inner}</svg>`;
/** The workshop, its door open to the stage that comes next. */
const WALL = svg('0 0 400 400', `<path fill="#0f2b33" d="M0 0H72V334H0ZM328 0H400V334H328ZM72 0H328V52H72Z"/><path fill="#0c242b" d="M20 0h34v330H20ZM346 0h34v330h-34Z"/>
<path fill="#071a20" d="M0 334H400V400H0Z"/><path fill="#1b434d" d="M0 330H400V334H0ZM68 52h5v278h-5ZM327 52h5v278h-5ZM68 52H332V57H68Z"/>
<path fill="#0a1f26" d="${[90, 130, 170, 210, 250, 290].map((x) => `M${x} 30h20l-12 22h-20Z`).join('')}M0 22H400V30H0Z"/><path fill="none" stroke="#0a1f26" stroke-width="5" d="M92 52V92a11 11 0 1 0 16 10"/>`, 'preserveAspectRatio="xMidYMax slice"');
const PAD = svg('0 0 300 84', `<ellipse cx="150" cy="50" rx="146" ry="32" fill="#040e11"/><ellipse cx="150" cy="40" rx="142" ry="32" fill="#2a545c"/><ellipse cx="150" cy="36" rx="142" ry="32" fill="#1c3740"/>
<ellipse cx="150" cy="36" rx="122" ry="26" fill="none" stroke="#d4a861" stroke-width="5" stroke-dasharray="26 15"/><ellipse cx="150" cy="36" rx="100" ry="20" fill="#24505a"/><ellipse cx="150" cy="36" rx="100" ry="20" fill="none" stroke="#0c242b" stroke-width="2"/>`);

export interface Home extends Screen {
  /** The robot hops, and the new Power floats up. */
  cheer(gain: number): void;
}

/** Three things and no more: the robot, one upgrade, Play. Everything else has its own page. */
export function createHome(ctx: Ctx, stages: Stages): Home {
  const { meta } = ctx;
  let wears = '', seen = '', mate = '';

  // The robot stays on the page between draws, so it never stops breathing.
  const robot = keyed(button('pm-robot', () => { ctx.sound('tap'); if (!greet(robot)) ctx.go('items'); }), 'robot'), floats = h('span', 'pm-floats');
  // Once each time the game is opened, a spark runs along and lights his name.
  const name = h('h2', 'pm-wordmark lit', ...[...'Prismwatch\u00a0V3'].map((letter, i) => { const one = h('span', '', letter); one.style.setProperty('--i', String(i)); return one; }));
  name.setAttribute('aria-label', 'Prismwatch V3');
  setTimeout(() => name.classList.remove('lit'), 2600);
  // His helper hovers at his side, with its name. A tap opens the crew.
  const buddy = keyed(button('pm-buddy', () => { ctx.sound('tap'); ctx.go('robots'); }), 'helper');
  const door = h('div', 'pm-door'), hero = h('div', 'pm-hero', door, pic(WALL, 'pm-wall'), h('span', 'pm-lamp'), pic(PAD, 'pm-pad'), robot, buddy, name, floats);

  function offer(): HTMLElement | null {
    const { info, save } = meta;
    const first = mustChoose(meta), [fresh] = first ? [] : unseenGuns(meta);
    const patrol = first || ctx.waiting() ? null : patrolOffer(meta, Date.now());
    if (patrol) return keyed(button('pw-plate pw-side pm-offer pm-return', () => {
      ctx.sound('tap'); ctx.go('goals');
    }, h('span', '', h('strong', '', `Patrol · +${amount(patrol.coins)} coins`),
      patrol.upgrade ? h('small', '', `Enough for weapon level ${patrol.upgrade.level}`) : null), pic(ICONS.right)), 'offer');
    const chests = info.features.crates ? Object.values(save.crates).reduce((n, have) => n + (have ?? 0), 0) : 0;
    if (chests && !first) return keyed(button('pw-plate pw-side pm-offer', () => {
      ctx.sound('tap'); ctx.go('crates');
    }, h('strong', '', chests === 1 ? 'Open a chest' : `Open ${chests} chests`), pic(ICONS.right)), 'offer');
    // Until he has a goal of his own, merging has no aim. Later the button shows how far he is.
    const mine = chosenGoal(save), done = mine ? goalView(meta, mine).done : 0;
    const goalOffer = (text: string) => keyed(button('pw-plate pw-side pm-offer', () => {
      ctx.sound('tap'); ctx.go('items'); ctx.sheet(goalSheet(ctx));
    }, h('strong', '', text), pic(ICONS.right)), 'offer');
    if (!mine && !first && info.gun && save.runs >= 2) return goalOffer('★ Pick your goal');
    const best = first ? null : suggestion(meta);
    if (best?.kind === 'wear-best' && best.whole) return keyed(button('pw-plate pw-side pm-offer', () => {
      ctx.sound('tap'); ctx.go('items');
    }, h('strong', '', '★ ' + best.title), pic(ICONS.right)), 'offer');
    if (fresh) return keyed(button('pw-plate pw-side pm-offer', () => {
      ctx.sound('tap'); ctx.weapons(fresh.gun);
    }, h('strong', '', `New weapon: ${fresh.name}`), pic(ICONS.right)), 'offer');
    const robotReady = info.features.heroes && info.heroes.some(h => h.ready);
    const special = info.specials.find(s => s.wanted);
    const open = first ? () => ctx.chooseWeapon() : special ? () => ctx.weapons(special.gun) : info.next.now ? () => ctx.go('items') : robotReady ? () => ctx.go('robots') : null;
    const goal = info.features.heroes && info.heroes.find(h => h.set === save.goal && h.needs !== null);
    if (!open && goal && goal.done > 0) return keyed(button('pw-plate pw-side pm-offer', () => {
      ctx.sound('tap'); ctx.go('robots');
    }, h('strong', '', setDef(goal.set).name + ' helper · ' + goal.done + '/6 pieces'), pic(ICONS.right)), 'offer');
    if (mine && !open && done < 6) return goalOffer(`★ ${kitName(mine)} set · ${done}/6`);
    if (!open) return goalBar(info.next);
    const text = info.next.text;
    return keyed(button('pw-plate pw-side pm-offer', () => { ctx.sound('tap'); open(); },
      h('strong', '', text), pic(ICONS.right)), 'offer');
  }

  /** A run that was left in the middle comes first. */
  function playButtons(): HTMLElement {
    const run = ctx.waiting();
    if (!run) {
      const { save } = meta, stage = stages.stage;
      const scar = stages.endless || save.ascension || save.stagesWon.includes(stage) ? 0 : save.scars[stage] ?? 0;
      const left = Math.round(100 * (1 - scar));
      const rematch = left < 100 && !mustChoose(meta);
      return h('div', '', keyed(button('pw-plate pw-main pm-play', () => ctx.play(),
        rematch ? h('strong', '', 'Rematch') : 'Play', rematch ? h('span', 'pm-rematch-health', `Boss starts at ${left}%`) : null), 'play'));
    }
    return h('div', 'pm-play-two', keyed(button('pw-plate pw-side pm-play', () => ctx.play(), 'New run'), 'new-run'), keyed(button('pw-plate pw-main pm-play', () => ctx.resume(), h('strong', '', 'Continue'), h('span', '', `Stage ${run.stage}, wave ${run.wave}`)), 'play'));
  }

  return {
    get title() { return meta.info.form.name; },
    cheer(gain) {
      if (!greet(robot)) replay(robot, 'hop');
      const text = h('i', '', `+${amount(gain)} Power`);
      setTimeout(() => text.remove(), FLOAT_MS);
      floats.replaceChildren(text);
    },
    draw() {
      const { info } = meta, partner = info.outfit.partner, key = `${meta.save.worn.gun}-${info.form.name}-${info.outfit.form}-${outfitKey(info.outfit)}-${wardrobeKey(visibleGear(info.outfit))}`, beside = partner ? `${partner.set}-${partner.rank}` : '', look = stageLook(stages.stage);
      if (key !== wears) {
        wears = key;
        robot.replaceChildren(living(info.outfit, 'pm-home-rusty', meta.save.worn.gun ? tierOf(meta.save.worn.gun) : undefined));
        // The helper keeps out of the way of his weapon.
        buddy.classList.toggle('left', pointsRight(info.outfit));
      }
      buddy.hidden = !partner;
      if (partner && beside !== mate) {
        const { name } = setDef(partner.set);
        buddy.replaceChildren(flying(partner.set, partner.rank), h('span', '', name));
        buddy.setAttribute('aria-label', `${name}, Rusty’s helper`);
      }
      mate = beside;
      const place = `${look}-${worldOf(stages.stage)?.image}`;
      if (place !== seen) {
        seen = place;
        const backdrop = sky(look, 0.9, stages.stage, (world) => { if (seen === place) hero.classList.toggle('in-world', world); });
        door.replaceChildren(backdrop);
        const world = worldOf(stages.stage);
        if (world) atmosphere(backdrop, world);
      }
      robot.setAttribute('aria-label', 'Greet Rusty');
      return { body: [hero, offer(), stages.line()], foot: playButtons() };
    },
  };
}
