import { SETS, type GunId, type GunInfo, type SetId, type SpecialInfo } from '../../contracts';
import { GUN_MASTERY, gunRecord, MEDALS, medalLevel } from '../../data/mastery';
import { starsOf } from '../../meta/mythic';
import { keepsBoth, seenItem, SPECIAL_FROM } from '../../data';
import { button, h, pic } from '../game/dom';
import { ICONS } from '../game/icons';
import { gunArt, itemArt } from './art';
import { itemName, kitName, mergeView, levelView, setDef, specialRecipe, tierName, tierOf } from './inventory';
import { itemSheet, levelPanel, raise } from './items';
import { mustChoose, unseenGuns } from './logic';
import { fuse, merge, mergeNotice } from './moment';
import { keyed, price, type Ctx, type Sheet } from './parts';

function source(g: GunInfo, special: boolean) {
  if (g.found) return special ? 'Make it again.' : 'Find it again in chests.';
  if (special) return 'Combine the two weapons above.';
  return g.stage ? `Boss of stage ${g.stage}` : 'From chests';
}

/** Keep selection local to this visit, including returns from an item or a locked preview. */
export function weaponSheet(ctx: Ctx, preview?: GunId): Sheet {
  const { meta } = ctx;
  const equipped = () => meta.info.guns.find(g => g.held);
  let family: SetId | 'all' = meta.info.guns.find(g => g.gun === preview)?.set ?? equipped()?.set ?? SETS[0];
  let highlight = preview;

  function markSeen() {
    for (const g of unseenGuns(meta)) {
      if (family === 'all' || g.set === family) ctx.act({ kind: 'seen', id: seenItem(g.gun) }, undefined, true);
    }
  }
  markSeen();

  function picker() {
    const fresh = unseenGuns(meta);
    function choice(set: SetId | 'all') {
      const name = set === 'all' ? 'See all' : meta.info.guns.find(g => g.set === set)!.type;
      const news = fresh.some(g => g.set === set);
      const el = keyed(button('pm-family', () => {
        if (family === set) return;
        family = set;
        highlight = undefined;
        ctx.sound('tap');
        markSeen();
        const scroll = el.closest('.pm-scroll');
        if (scroll) scroll.scrollTop = 0;
        ctx.refresh();
        ctx.guard();
      }, name, news ? h('span', 'pm-dot') : null), `family-${set}`);
      if (set !== 'all') el.dataset.set = set;
      el.setAttribute('aria-pressed', String(set === family));
      if (news) el.setAttribute('aria-label', name + ', new weapon');
      return el;
    }
    const nav = h('div', 'pm-families', ...SETS.map(choice), choice('all'));
    nav.setAttribute('role', 'group');
    nav.setAttribute('aria-label', 'Weapon families');
    return nav;
  }

  function backTo(gun: GunId, from: HTMLElement) {
    const scroll = from.closest('.pm-scroll'), top = scroll?.scrollTop ?? 0;
    return keyed(button('pm-quiet', () => {
      highlight = gun;
      ctx.sheet(rack);
      if (scroll) scroll.scrollTop = top;
      ctx.guard();
    }, 'Back to weapons'), 'back-rack');
  }

  function tile(g: GunInfo, special = false) {
    const { features, specials } = meta.info, worn = meta.save.worn.gun;
    const lower = worn && g.held && worn !== g.best;
    const inUse = lower ? `Using tier ${tierName(tierOf(worn), starsOf(meta.save, worn))}` : 'In use';
    const note = g.best ? (g.held ? inUse : '') : source(g, special);
    const sleeping = !!g.best && tierOf(g.best) > meta.info.limits.tier;
    const art = g.best ? itemArt(g.best, sleeping, starsOf(meta.save, g.best)) : gunArt(g.gun, special ? SPECIAL_FROM : 1);
    const { best, level } = gunRecord(meta.save, g.gun), next = GUN_MASTERY[level];
    const showRecord = features.endless && g.found;
    const earned = medalLevel(meta.save, g.gun);
    const goal = MEDALS[earned]?.goal ?? 'Campaign mastered';
    const medal = g.found ? h('span', 'pm-medal', ...MEDALS.map((_, i) =>
      h('i', i < earned ? 'earned' : '')), h('span', '', goal)) : null;
    const badge = earned ? MEDALS[earned - 1]!.name + ' medal' : '';
    if (medal) medal.title = [badge, goal].filter(Boolean).join(' · ');
    const record = showRecord ? h('span', 'pm-gun-mastery',
      h('span', '', `Best ${best} · ${level}/${GUN_MASTERY.length}`),
      next ? h('span', '', `Wave ${next.wave} `, price(next.coins, true)) : h('strong', '', 'Mastered')) : null;
    const spoken = showRecord ? `Endless best ${best} waves held. Mastery ${level} of ${GUN_MASTERY.length}. ` +
      (next ? `Beat the wave ${next.wave} boss for ${next.coins} coins` : 'Mastered') : '';
    const attack = g.text.split('. ')[0]!;
    const grade = g.best ? `Tier ${tierName(tierOf(g.best), starsOf(meta.save, g.best))}` : '';
    const plan = g.best && mergeView(meta,g.best);
    const needed = plan?.need ?? 3, have = Math.min(needed,plan?.have ?? 0);
    const status = plan?.canMerge ? 'Ready to merge' : plan ? `${have} of ${needed}` : g.best ? 'Top tier' : '0 of 3';
    const progress = h('span','pm-copy-count',h('span','',status),
      ...Array.from({length:needed},(_,n)=>h('i',n<have?'on':'')));
    const el = keyed(button(`pm-gun-tile${g.best ? '' : ' missing'}${g.held ? ' held' : ''}`, () => {
      ctx.sound('tap');
      const back = backTo(g.gun, el);
      if (g.best) ctx.sheet(itemSheet(ctx, 'gun', g.best, back));
      else ctx.sheet({
        id: 'item-preview', title: g.name,
        head: () => ({ art: gunArt(g.gun, special ? SPECIAL_FROM : 1), line: h('p', '', g.type) }),
        draw: () => [h('div', 'pm-focus', h('h3', '', g.word.toUpperCase()), h('p', '', g.text)),
          special ? recipe(specials.find(s => s.gun === g.gun)!) : h('p', 'pm-state', note), back],
      });
      ctx.guard();
    }, art, h('span', 'pm-gun-label',
      h('strong', '', g.best ? g.name : g.type),
      h('em', '', [(special ? setDef(g.set).builds.slice(0, 2).map(b => b.name).join(' + ') : g.type).toUpperCase(), grade, sleeping ? 'Sleeping' : ''].filter(Boolean).join(' · ')),
      h('span', 'pm-attack', attack),
      note && (!special || g.found) ? h('span', 'pm-source', g.held ? pic(ICONS.check) : null, note) : null,
      progress, medal, record)), `gun-${g.gun}`);
    if (highlight === g.gun) el.classList.add('highlight');
    el.setAttribute('aria-label', [g.name, g.type, g.word, grade, note, sleeping ? 'sleeping' : '', attack, status, badge, medal ? goal : null, spoken].filter(Boolean).join(', '));
    return el;
  }
  function recipe(s: SpecialInfo) {
    const worn = meta.save.worn.gun, held = equipped();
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
      tier ? null : h('p', 'pm-dim', plan.needs),
      sleeps ? h('p', 'pm-dim', `Opens after stage ${limits.opens[needs - 1]}.`) : null,
      mismatch ? h('p', 'pm-warning', 'Match their tiers to merge.') : null,
      tier ? h('p', 'pm-ready', `Ready at tier ${tierName(tier)}`) : null), make);
  }
  function group(s: SpecialInfo) {
    const [one, two, special] = meta.info.guns.filter(g => g.set === s.set);
    const row = h('section', 'pm-gun-row', family === 'all' ? h('h3', '', kitName(s.set) + ' weapons') : null,
      tile(one!), tile(two!), h('div', 'pm-special', h('strong','pm-next-weapon','Next weapon'), tile(special!, true), recipe(s)));
    row.dataset.set = s.set;
    return row;
  }

  const rack: Sheet = {
    id: 'weapons', title: 'Weapons',
    head() {
      const { guns, features } = meta.info, found = guns.filter(g => g.found);
      const gold = guns.filter(g => medalLevel(meta.save, g.gun) === MEDALS.length).length;
      const mastered = found.filter(g => gunRecord(meta.save, g.gun).level === GUN_MASTERY.length).length;
      return { art: h('span'), line: h('p', 'pm-dim', `${found.length}/${guns.length} found · ${gold} gold`,
        features.endless ? h('span', 'pm-rack-mastery', ` · ${mastered} Endless masters`) : null) };
    },
    draw() {
      const held = equipped(), worn = meta.save.worn.gun;
      const selected = meta.info.guns.filter(g => family === 'all' || g.set === family);
      const ready = selected.find(g => g.best && mergeView(meta,g.best)?.canMerge);
      const {cost} = levelView(meta.info,'gun'), level = meta.info.slots.gun.level;
      const upgrade = ready?.best ? keyed(button('pw-plate pw-main', () => {
        merge(ctx,ready.best!,starsOf(meta.save,ready.best!));
        ctx.guard();
      },'Merge '+ready.name), 'rack-merge') : worn && cost !== null ? keyed(button('pw-plate pw-main', () => {
        raise(ctx,'gun');
        ctx.guard();
      }, `Level ${level+1} · Damage `, price(cost)), 'rack-level') : null;
      if (upgrade && !ready && cost !== null) upgrade.disabled = meta.save.coins < cost;
      const groups = meta.info.specials.filter(s => family === 'all' || s.set === family);
      const current = held && worn ? keyed(button('pw-plate pw-side pm-held-copy', () => {
        ctx.sound('tap');
        ctx.sheet(itemSheet(ctx, 'gun', worn, backTo(held.gun, current!)));
        ctx.guard();
      }, `In use · ${itemName(worn)} · Tier ${tierName(tierOf(worn), starsOf(meta.save, worn))}${tierOf(worn) > meta.info.limits.tier ? ' · Sleeping' : ''}`), 'held-copy') : null;
      return [
        mustChoose(meta) ? keyed(button('pw-plate pw-main', () => ctx.chooseWeapon(), 'Choose your first weapon'), 'first-gun') : null,
        picker(), upgrade, ...groups.map(group),
        current ?? levelPanel(ctx, 'gun', true),
      ];
    },
  };
  return rack;
}
