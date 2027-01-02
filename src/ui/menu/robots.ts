import { SETS, SLOTS, type SetId } from '../../contracts';
import { gunId, HERO, itemKey } from '../../data';
import { chosenGoal } from '../../data/goal';
import { button, h, pic } from '../game/dom';
import { ICONS } from '../game/icons';
import { flying, helper, itemArt, living } from './art';
import { huntStage, itemDef, setDef, slotDef, tierName } from './inventory';
import { disclosure, keyed, stepper, type Ctx, type Screen } from './parts';
import type { Stages } from './stage';

export function createRobots(ctx: Ctx, stages: Stages): Screen {
  const details = disclosure(ctx, 'Gear requirements');
  const { meta } = ctx;
  let set: SetId = meta.save.goal;
  function turn(by: number) {
    set = SETS[(SETS.indexOf(set) + by + SETS.length) % SETS.length]!;
    ctx.sound('tap');
    ctx.refresh();
  }
  return {
    title: 'Crew',
    enter() { details.reset(); set = meta.info.heroes.find(h => h.ready)?.set ?? meta.save.goal; },
    draw() {
      const { save, info } = meta, hero = info.heroes.find(h => h.set === set)!;
      const { name, kit } = setDef(set), { rank, needs, have, done, opensAt, ready } = hero, hunting = huntStage(info, set);
      const piece = (slot: typeof SLOTS[number]) => {
        if (slot === 'gun' || slot === 'pack') {
          const best = info.bag.find(b => itemDef(b.item).slot === slot);
          return best?.item ?? itemKey(slot === 'gun' ? gunId(set, 0) : `${set}-pack`, needs || 1);
        }
        return itemKey(`${set}-${slot}`, have[slot] || needs || 1);
      };
      const title = h('div', 'pm-chapter pm-roster',
        stepper('Previous helper', ICONS.left, true, () => turn(-1), 'robot-prev'),
        h('span', '', h('h2', '', `${name} · ${kit}`), h('span', 'pm-dim', rank ? `Rank ${rank}` : 'Recruit')),
        stepper('Next helper', ICONS.right, true, () => turn(1), 'robot-next'));
      const pieces = SLOTS.map(slot => {
        const tier = have[slot], full = needs === null || tier >= needs;
        const label = `${tier ? tierName(tier) : '–'}${needs ? ` / ${tierName(needs)}` : ''}`;
        const tile = h('span', `pm-slot pm-required ${full ? 'full' : ''}`, itemArt(piece(slot)),
          h('strong', 'pm-slot-level', label), full ? pic(ICONS.check) : null);
        tile.setAttribute('role', 'img');
        tile.setAttribute('aria-label', `${slotDef(slot).name} · ${label}`);
        return tile;
      });
      const collect = () => ctx.act({ kind: 'goal', set }, 'tap');
      const picture = rank ? flying(set, rank) : helper(set, 1, true);
      const mine = chosenGoal(save) === set;
      const stand = !mine ? keyed(button('pm-stand', collect, picture), 'collect') : h('div', 'pm-stand', picture);
      if (!mine) stand.setAttribute('aria-label', `Make ${kit} my goal`);
      const rack = h('div', details.open ? 'pm-rack' : 'pm-portrait', stand, ...(details.open ? pieces : []));
      const build = () => {
        if (!ctx.act({ kind: 'build-hero', set }, 'evolve', true)) return;
        const built = meta.info.heroes.find(h => h.set === set)!.rank;
        if (!built) return;
        ctx.moment({
          size: 'robot', eyebrow: `Rank ${built}`, title: rank ? `${name} grows stronger` : `${name} joins Rusty.`,
          text: `${meta.info.heroBonus} to all damage`, button: 'Continue', tier: HERO.tiers[built - 1],
          inputs: SLOTS.map(piece), before: helper(set, built, true),
          art: h('span', 'pm-duo', living(meta.info.outfit), flying(set, built, 'happy')),
        });
      };
      const hunt = hunting ? keyed(button('pw-plate pw-side pm-hunt', () => {
        stages.choose(hunting, false); ctx.sound('tap'); ctx.go('home');
      }, `Stage ${hunting} drops ${kit} gear`, pic(ICONS.right)), 'hunt') : h('p', 'pm-dim', `Find ${kit} gear in chests.`);
      const goal = keyed(button('pw-plate pw-side', collect, mine ? `★ ${kit} is your goal` : `Make ${kit} my goal`), 'goal');
      goal.disabled = mine;
      goal.setAttribute('aria-pressed', String(mine));
      const active = save.partner === set;
      const partner = keyed(button('pw-plate pw-side', () => ctx.act({ kind: 'partner', set: active ? null : set }, 'tap'), active ? 'Leave at home' : 'Fight beside Rusty'), 'partner');
      const gain = needs ? `${done} of ${SLOTS.length} at ${tierName(needs)} · Rank ${rank + 1} gives +${Math.round(HERO.share * 100)}% to all damage and ${Math.round(HERO.power.at(rank)! * 100)}% weapon power.${opensAt ? ` Opens after stage ${opensAt}.` : ''}` : 'Top rank';
      return { body: [title, rack, details.open ? h('p', 'pm-rank', mine && needs ? `Collect the ${kit} set and ${name} joins you.` : 'Collect four matching armour pieces, any weapon and any backpack. You keep all six.') : null, h('p', 'pm-rank', gain),
        ready ? keyed(button('pw-plate pw-main pm-build', build, rank ? `Raise ${name}’s rank` : `Build ${name}`), 'build-hero') : hunt,
        h('div', 'pm-two', goal, rank ? partner : null), details.control()] };
    },
  };
}
