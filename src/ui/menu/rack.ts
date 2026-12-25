import type { GunId, GunInfo, SpecialInfo } from '../../contracts';
import { GUN_MASTERY, gunRecord } from '../../data/mastery';
import { starsOf } from '../../meta/mythic';
import { keepsBoth, seenItem, SPECIAL_FROM } from '../../data';
import { button, h, pic } from '../game/dom';
import { ICONS } from '../game/icons';
import { gunArt, itemArt } from './art';
import { itemName, setDef, specialRecipe, tierName, tierOf } from './inventory';
import { itemSheet, levelPanel } from './items';
import { mustChoose, unseenGuns } from './logic';
import { fuse, mergeNotice } from './moment';
import { keyed, price, type Ctx, type Sheet } from './parts';

function source(g: GunInfo, special: boolean) {
  if (g.found) return special ? 'Make it again.' : 'Find it again in chests.';
  if (special) return 'Merge both weapons in this set.';
  return g.stage ? `Boss of stage ${g.stage}` : 'From chests';
}

/** The collection stays in set order. Opening from an offer brings that set into view. */
export function weaponSheet(ctx: Ctx, preview?: GunId): Sheet {
  const { meta } = ctx;
  const { guns, specials, features } = meta.info;
  const found = guns.filter(g => g.found);
  const mastered = found.filter(g => gunRecord(meta.save, g.gun).level === GUN_MASTERY.length).length;
  const worn = meta.save.worn.gun, held = guns.find(g => g.held);
  const lower = worn && held && worn !== held.best;
  for (const g of unseenGuns(meta)) ctx.act({ kind: 'seen', id: seenItem(g.gun) }, undefined, true);
  const backTo = (gun: GunId) => keyed(button('pm-quiet', () => ctx.weapons(gun), 'Back to weapons'), 'back-rack');
  function tile(g: GunInfo, special = false) {
    const inUse = lower ? `Using tier ${tierName(tierOf(worn), starsOf(meta.save, worn))}` : 'In use';
    const note = g.best ? (g.held ? inUse : '') : source(g, special);
    const sleeping = !!g.best && tierOf(g.best) > meta.info.limits.tier;
    const art = g.best ? itemArt(g.best, sleeping, starsOf(meta.save, g.best)) : gunArt(g.gun, special ? SPECIAL_FROM : 1);
    const { best, level } = gunRecord(meta.save, g.gun), next = GUN_MASTERY[level];
    const showRecord = features.endless && g.found;
    const record = showRecord ? h('span', 'pm-gun-mastery',
      h('span', '', `Best ${best} · ${level}/${GUN_MASTERY.length}`),
      next ? h('span', '', `Wave ${next.wave} `, price(next.coins, true)) : h('strong', '', 'Mastered')) : null;
    const spoken = showRecord ? `Endless best ${best} waves held. Mastery ${level} of ${GUN_MASTERY.length}. ` +
      (next ? `Beat the wave ${next.wave} boss for ${next.coins} coins` : 'Mastered') : '';
    const el = keyed(button(`pm-gun-tile${g.best ? '' : ' missing'}${g.held ? ' held' : ''}`, () => {
      ctx.sound('tap');
      const back = backTo(g.gun);
      if (g.best) ctx.sheet(itemSheet(ctx, 'gun', g.best, back));
      else ctx.sheet({
        id: 'item-preview', title: g.name,
        head: () => ({ art: gunArt(g.gun, special ? SPECIAL_FROM : 1), line: h('p', '', g.type) }),
        draw: () => [h('div', 'pm-focus', h('h3', '', g.word.toUpperCase()), h('p', '', g.text)),
          special ? recipe(specials.find(s => s.gun === g.gun)!) : h('p', 'pm-state', note), back],
      });
      ctx.guard();
    }, art, h('span', 'pm-gun-label', h('strong', '', g.type), h('em', '', g.word.toUpperCase()), record),
    note && (!special || g.found) ? h('span', 'pm-source', note) : null,
    g.held ? pic(ICONS.check) : null), `gun-${g.gun}`);
    el.setAttribute('aria-label', [g.name, g.type, g.word, g.best ? `Tier ${tierName(tierOf(g.best), starsOf(meta.save, g.best))}` : '', note, sleeping ? 'sleeping' : '', spoken].filter(Boolean).join(', '));
    return el;
  }
  function recipe(s: SpecialInfo) {
    const plan = specialRecipe(s, meta.save), tier = s.ready;
    const make = tier ? keyed(button('pw-plate pw-main pm-fuse', () => {
      ctx.sound('tap');
      const name = setDef(s.set).builds[2].gun, swaps = worn && !starsOf(meta.save, worn) && held?.set !== s.set && tierOf(worn) <= tier;
      const text = [`Uses up both weapons at tier ${tierName(tier)}.`, swaps ? `Rusty will hold ${name}.` : '', mergeNotice(ctx)].filter(Boolean).join(' ');
      ctx.ask({ title: `Make ${name}?`, text, yes: 'Merge', no: 'Keep both', primary: true },
        () => fuse(ctx, s), () => ctx.act({ kind: 'seen', id: keepsBoth(s.set, tier) }));
    }, 'Merge'), `fuse-${s.set}`) : null;
    const { limits } = meta.info, [one, two] = s.have, needs = one === two ? Math.max(one, SPECIAL_FROM) : SPECIAL_FROM;
    const sleeps = !tier && limits.tier < needs, mismatch = !tier && !sleeps && s.have.every(t => t >= SPECIAL_FROM);
    return h('div', 'pm-special-recipe', h('div', '', h('strong', '', plan.labels.join(' + ')),
      h('p', 'pm-dim', plan.needs),
      sleeps ? h('p', 'pm-dim', `Opens after stage ${limits.opens[needs - 1]}.`) : null,
      mismatch ? h('p', 'pm-warning', 'Match their tiers to merge.') : null,
      tier ? h('p', 'pm-ready', `Ready at tier ${tierName(tier)}`) : null), make);
  }
  const groups = specials.map(s => {
    const [one, two, special] = guns.filter(g => g.set === s.set);
    const group = h('section', 'pm-gun-row', h('h3', '', setDef(s.set).name),
      tile(one!), tile(two!), h('div', 'pm-special', tile(special!, true), recipe(s)));
    group.dataset.set = s.set;
    if (preview && guns.find(g => g.gun === preview)?.set === s.set) {
      group.querySelector(`[data-key="gun-${preview}"]`)?.classList.add('highlight');
      requestAnimationFrame(() => { if (group.isConnected) group.scrollIntoView({ block: 'start' }); });
    }
    return group;
  });
  return {
    id: 'weapons', title: 'Weapons',
    head: () => ({ art: h('span'), line: h('p', 'pm-dim', `${found.length} of ${guns.length} found`,
      features.endless ? h('span', 'pm-rack-mastery', `Endless mastery · ${mastered}/${guns.length} guns`) : null) }),
    draw: () => [
      mustChoose(meta) ? keyed(button('pw-plate pw-main', () => ctx.chooseWeapon(), 'Choose your first weapon'), 'first-gun') : null,
      !worn ? levelPanel(ctx, 'gun', true) : null,
      held && worn && !preview ? keyed(button('pw-plate pw-side', () => {
        ctx.sound('tap');
        ctx.sheet(itemSheet(ctx, 'gun', worn, backTo(held.gun)));
        ctx.guard();
      }, `In use · ${itemName(worn)} · Tier ${tierName(tierOf(worn), starsOf(meta.save, worn))}${tierOf(worn) > meta.info.limits.tier ? ' · Sleeping' : ''}`), 'held-copy') : null,
      ...groups,
    ],
  };
}
