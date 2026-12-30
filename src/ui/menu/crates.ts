import type { CrateId, ItemTier } from '../../contracts';
import { CHEST_GUN, chestLevel, CRATES, holdsGun, MILESTONES, SURE, WONDER, WONDER_TIER } from '../../data';
import { chestWins, wonders as hasWonders } from '../../meta/progression';
import { button, h } from '../game/dom';
import { tierName } from './inventory';
import { crateQueue, unexplained } from './logic';
import { buyButton, cratePic, introLine, keyed, stageButton, type Ctx, type Screen } from './parts';

const waves = [...new Set(MILESTONES.map((m) => m.wave))];
const WAVES_TEXT = `${waves.slice(0, -1).join(', ')} and ${waves.at(-1)}`;

export function createCrates(ctx: Ctx): Screen {
  const { meta } = ctx;
  let intro: ReturnType<typeof unexplained> = null;

  function crateCard(id: CrateId, total: number): HTMLElement {
    const { save, info } = meta, def = CRATES[id], have = save.crates[id] ?? 0, cost = info.crateCost[id];
    const wins = chestWins(save, id), level = chestLevel(wins), canWonder = hasWonders(save, wins);
    const chance = (share: number, i: number) => {
      if (!share) return null;
      const el = h('li', '', h('strong', '', tierName((i + 1) as ItemTier)), h('span', '', `${share}%`));
      el.dataset['tier'] = String(i + 1);
      el.setAttribute('aria-label', `${tierName((i + 1) as ItemTier)}, ${share} percent`);
      return el;
    };
    const odds = h('ul', 'pm-odds', ...def.odds[level]!.map(chance)), { wonder } = info;
    const wonders = canWonder || id === 'star' ? h('ul', 'pm-odds pm-wonder-odds', ...wonder.odds[id].map((share, i) => chance(share, WONDER_TIER - 1 + i))) : null;
    const [legend, myth] = save.starLuck ?? [0, 0], [most, rarest] = WONDER.starWithin;
    const sure = id === 'star' ? h('p', 'pm-pity', `Legendary or better within ${most - legend}, Mythic within ${rarest - myth}`) : canWonder && def.pity !== null ? h('p', 'pm-pity', `Legendary or better within ${wonder.within[0]}, Mythic within ${wonder.within[1]}`) : null;
    const open = have
      ? keyed(button(total === 1 ? 'pw-plate pw-main' : 'pw-plate pw-side', () => { ctx.sound('tap'); ctx.openCrates(Array<CrateId>(have).fill(id)); }, 'Open'), `open-${id}`)
      : id === 'star' && !canWonder ? stageButton(`buy-${id}`, `Opens at stage ${wonder.from}`)
      : buyButton(ctx, 'Buy', `Buy a ${def.name}`, cost, () => { ctx.burst(`crate-${id}`); ctx.act({ kind: 'buy-crate', crate: id }, 'buy'); ctx.guard(); }, `buy-${id}`, 'pw-side');
    if (have) open.setAttribute('aria-label', `Open ${have} ${def.name}${have > 1 ? 's' : ''}`);
    const weapon = holdsGun(id) ? h('strong', 'pm-guarantee', 'One weapon inside') : null;
    const when = info.pity <= 1 ? 'next chest' : `within ${info.pity} chests`;
    return keyed(h('section', `pm-crate ${have ? 'have' : ''}${id === 'star' ? ' star' : ''}`, h('h2', '', wins < save.stagesWon.length ? `${def.name} · Lv ${level + 1}` : def.name), h('div', 'pm-crate-art', cratePic(id), have ? h('span', 'pm-count', `x${have}`) : null),
      h('p', 'pm-contents', `${def.pieces} items`, weapon), h('div', 'pm-all-odds', h('small', 'pm-dim', 'Per item'), odds,
        wonders ? h('small', 'pm-dim', 'One upgrade roll per chest') : null, wonders), h('div', '', id === 'star' ? null : h('p', 'pm-pity', def.pity === null ? '' : `Tier ${tierName(SURE[level]!)} or better ${when}`), sure), open), `crate-${id}`);
  }

  return {
    title: 'Chests',
    enter() { intro = unexplained(meta, 'crates'); },
    draw() {
      const queue = crateQueue(meta.save), { chests } = meta.info;
      const left = chests.better === null ? 0 : chests.better - meta.save.stagesWon.length;
      return {
        body: [introLine(intro), h('p', 'pm-chest-level', h('strong', '', `Chest level ${chests.level}`), left ? ` · Win ${left} more stage${left === 1 ? '' : 's'} for better odds` : ' · Best odds'), h('div', 'pm-crates', ...(Object.keys(CRATES) as CrateId[]).map(id => crateCard(id, queue.length))),
          meta.info.gun ? h('p', 'pm-weapon-odds', meta.info.outfit.build === 2 ? 'Special weapons come from merging.' : `${CHEST_GUN.held}% of weapons match the one you hold.`) : null,
          meta.info.wonder.open ? null : h('p', 'pm-dim', `From stage ${meta.info.wonder.from} on, every chest can hold Legendary and Mythic items.`),
          h('p', 'pm-dim', `Earned chests grow. Bought chests keep their odds. Find them in missions and on your first clear of waves ${WAVES_TEXT} of each stage.`)],
        foot: queue.length > 1 ? h('div', 'pm-foot pm-foot-row', keyed(button('pw-plate pw-main', () => { ctx.sound('tap'); ctx.openCrates(queue); }, `Open all ${queue.length}`), 'open-all')) : null,
      };
    },
  };
}
