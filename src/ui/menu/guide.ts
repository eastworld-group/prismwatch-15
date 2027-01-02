import { HAIL_TEXT } from '../../data/runSkills';
import { ENDLESS_PAY, LATE } from '../../data/tour';
import { starsOf } from '../../meta/mythic';
import { DRAFT, PAIRS, WEAPONS, CARDS, CHAPTERS as JOURNEY, MERGE, SPECIAL_FROM, TIER_NAMES, PLAN_FAMILY, SCAR, STAGES, STRETCHES, TUNING, TURRET_MAX } from '../../data';
import { button, h, pic } from '../game/dom';
import { ICONS, shapeSvg } from '../game/icons';
import { symbol } from './sprite';
import { skillTree } from '../game/skillTree';
import { itemArt } from './art';
import { MERGE as MERGE_ICON } from './icons';
import { tierName } from './inventory';
import { chapterOf, frontier, mark, stageBoss, stageName, turretDef, WAVES } from './logic';
import { coinPic, group, keyed, type Ctx, type Screen } from './parts';
import { turretPic } from './wall';

export type Chapter = 'run' | 'items' | 'guns' | 'cards';
const CHAPTERS: readonly (readonly [Chapter, string])[] = [['items', 'Weapons'], ['run', 'A run'], ['guns', 'Wall'], ['cards', 'Cards']];

export interface Guide extends Screen { open(chapter: Chapter): void }

export function createGuide(ctx: Ctx): Guide {
  const { meta } = ctx;
  let chapter: Chapter = 'items';

  const fact = (art: HTMLElement, title: string, text: string) => h('div', 'pm-fact', art, h('div', '', h('strong', '', title), h('span', '', text)));

  function run(): HTMLElement[] {
    const { stages } = meta.info, won = stages.filter((s) => s.won).length;
    return [
      group('How a run works',
        fact(pic(ICONS.battle), `Boss on wave ${WAVES}`, 'Every run starts at wave 1 and takes a few minutes. The boss waits at the end. You can leave in the middle and go on later.'),
        fact(pic(ICONS.robots), 'Rusty fights by himself', 'He aims, fires and uses his skill. You decide what he becomes.'),
        fact(pic(ICONS.reroll), 'After each wave', 'Pick a card, a guest reward or a road. Cards last for one run.'),
        fact(pic(ICONS.energy), 'Black market', 'Defeat a mini-boss without losing city health while it fights. Once per campaign run, you can trade 20% of maximum city health for an Epic before your next card pick. Skip to keep your health.'),
        fact(pic(ICONS.mechanic), 'Guests change every run', 'The bar at the top shows who comes and when.'),
        fact(pic(ICONS.planner), 'Pick your build', `Once you have a real weapon, pick a build after wave 1. You see more of its cards and gain +${Math.round(100 * PLAN_FAMILY.damage)}% damage per card. Or take a trade for the whole run.`),
        fact(pic(ICONS.boss), 'Stop the Jaw Slam', 'In stage 1, Auto targets the valve. Damage cracks it. Break it to stop the slam. Tap on teal for a boost. Only the final charge slows to 1×.'),
        fact(pic(ICONS.boss), 'Ring attacks', 'Tap a weak point once. Rusty tracks it until the ring fills. Break the marked parts to cancel the attack and stun the boss. A manual counter reloads SSS and better weapons. Ring warnings slow to 1×.'),
        fact(pic(ICONS.boss), 'The boss remembers', `Until you win a stage, ${Math.round(SCAR.keeps * 100)}% of the damage you deal to its boss stays broken. The stripes show what’s gone, up to ${Math.round(SCAR.most * 100)}% of full health. The mark shows your previous best.`),
        fact(pic(ICONS.crossroads), 'Pick a road', `After waves ${STRETCHES.map((s) => s.from - 1).join(', ')}, take the calm road or face a harder fight for a bigger prize.`)),
      group('Endless',
        fact(pic(ICONS.coins), 'Every clear pays', 'Your highest cleared stage sets enemy strength and coin pay. Wave pay starts at 75% of campaign pay and rises to 100%, 125% and 150% after 15, 30 and 45 clears.'),
        fact(pic(ICONS.boss), `Wave ${ENDLESS_PAY.bountyFrom} and every ${TUNING.waves} waves after`, `Beat each bounty boss for ${1 + ENDLESS_PAY.bountyWaves} waves’ worth of coins. From wave ${LATE.bounty}, bosses pay ${LATE.bountyExtra} more waves. Milestone chests pay once.`),
        fact(pic(ICONS.planner), 'Plan for the next district', 'After wave 15, shielded elites, fast convoys and pincer attacks rotate between bosses. Once cards run low, Power cards give damage per copy and one bonus per pick. Bonuses double for the pick after each bounty boss. Late waves send tougher packs with a limit on group size.'),
        fact(pic(ICONS.check), 'Keep your earnings', 'After a clear, pause and choose Cash out to collect. A defeat pays the same for waves cleared. Choose Leave to continue later.')),
      group('Stages',
        fact(symbol('star-full', ICONS.goals), 'Winning a stage is your save point', 'The next stage stays open. Replay a stage to earn missing stars. Collect all three for a Prime chest.')),
      group('What you keep, win or lose',
        fact(pic(ICONS.coins), 'Coins and chests', 'A lost run pays too. The further you get, the more it pays.'),
        fact(pic(ICONS.robots), 'Every upgrade', 'Rusty keeps his items and levels.')),
      group('Chapters',
        ...JOURNEY.map((c, i) => fact(pic(stages.find((s) => s.id === c.last)!.won ? ICONS.check : ICONS.right), `${i + 1}. ${c.name}`, `${c.text}. Stages ${c.first} to ${c.last}.`)),
        fact(symbol('trophy', ICONS.goals), 'Trophies', 'The boss of every stage leaves one. It makes Rusty stronger for good.')),
      group(`The road ahead: ${won} of ${STAGES.length} stages won`, h('ol', 'pm-journey', ...stages.filter((s) => chapterOf(s.id) === chapterOf(frontier(meta))).map((s) => h('li', s.won ? 'done' : s.open ? 'next' : 'later',
        h('span', 'pm-road-node', s.won ? pic(ICONS.check) : String(s.id)), h('span', 'pm-journey-words', h('strong', '', stageName(s.id)), h('span', 'pm-dim', `Boss: ${stageBoss(s.id)}`)))))),
      h('p', 'pm-dim', 'In Ascension, beat all ten world bosses in any order. Tours 1–4 give a Legendary item. Tours 5–10 give a Mythic item.'),
    ];
  }

  function items(): HTMLElement[] {
    const tiers = h('ol', 'pm-tier-scale', ...TIER_NAMES.map((name, i) => {
      const badge = h('li', '', h('strong', '', name));
      badge.dataset.tier = String(i + 1);
      return badge;
    }));
    return [tiers, h('div', 'pm-weapon-guide',
      fact(itemArt(meta.save.worn.gun ?? 'rook-0:1', false, starsOf(meta.save, meta.save.worn.gun)), 'Rusty grows with his weapon', 'Choose one after your first run. Wear a higher tier to grow for good.'),
      fact(pic(MERGE_ICON), `Merge ${MERGE} items`, 'Choose the piece to upgrade. Two more of that slot and tier are consumed. Merging is permanent.'),
      fact(pic(ICONS.reroll), 'Move your upgrade coins', 'Open an upgraded slot and choose Reset level. Spend the full refund on any slot. Gear swaps keep your levels for free.'),
      fact(itemArt('rook-2:4'), 'Make a special weapon', `Merge both weapons of a set at the same tier, ${tierName(SPECIAL_FROM)} or higher.`),
      fact(itemArt('rook-armour:3'), 'Each armour piece boosts one thing', 'It has a quirk too, from tier A on. Match two, four or all six pieces for a set bonus.'),
      fact(itemArt('rook-0:8'), 'Legendary and Mythic', 'Add two more Mythic items of the same place to give a Mythic item a star. Five stars is the most.'),
      fact(coinPic(), 'Raise a place', 'Spend coins to level it up. Swap gear for free and keep the level.'))];
  }

  function guns(): HTMLElement[] {
    const { info } = meta;
    return [
      h('p', 'pm-lead', `Guns for the city wall. They fire on their own. There is room for ${info.pads.length}, and stages open the places.`),
      ...info.turrets.map((t) => {
        const def = turretDef(t.id);
        return h('section', 'pm-arm', h('div', 'pm-arm-head', turretPic(t.id, TURRET_MAX), h('div', '', h('strong', 'pm-name', def.name), h('span', 'pm-dim', def.text), h('span', 'pm-arm-end', `${t.level ? `Yours is ${mark(t.level)}: ${t.now}. ` : ''}${mark(TURRET_MAX)}: ${t.top} strength`))),
          h('ol', 'pm-turret-steps', ...def.steps.map((s) => h('li', (t.level ?? 0) >= s.level ? 'done' : '', h('strong', '', mark(s.level)), h('span', '', s.text)))));
      }),
    ];
  }

  function cards(): HTMLElement[] {
    const fusions = CARDS.filter((c) => c.effect.kind === 'fusion');
    return [
      h('p', 'pm-lead', `Pick one card at a time. Kills fill the energy bar so that card can count up to ×${TUNING.cardsPerPick}.`),
      group('Skill tree', h('p', 'pm-dim', 'Collect cards from one family to unlock both skills for this run. Tap any skill to inspect it.'), skillTree()),
      group('Make a plan',
        fact(pic(ICONS.goals), 'Build a card family', 'Three cards from one family unlock a skill. Six unlock its Legendary effect. Each pick fills one dot, even when it counts ×2 or ×3.'),
        fact(pic(ICONS.energy), 'Extra copies', 'At the limit, extra copies give damage and still count for the family. Skipping multiplies repairs too.'),
        fact(pic(ICONS.right), 'Read the big word', 'It says what the card does. The line below says how, and a green number is what your weapon gets.')),
      group('What to look for',
        fact(pic(ICONS.weapons), 'The same weapon again', 'Each copy raises its rank and counts toward its family.'),
        fact(pic(ICONS.lock), 'Rarer cards', 'Later waves offer better ones, and elites drop cores for even better ones.')),
      group(`Legendary pairs · Both weapons at rank ${DRAFT.pairRank}`,
        h('p', 'pm-dim', 'Choose a matching backpack before the run. Rank up both weapons to make their combo available.'),
        ...PAIRS.map(c => fact(pic(ICONS.weapons), c.name, c.needs!.weapons!.map(w => WEAPONS.find(d => d.id === w)!.name).join(' + ') + ' · ' + (c.id === 'pair-hail' ? HAIL_TEXT : c.text)))),
      group(`Fuse two families at rank ${TUNING.fusion.rank}`, ...fusions.map((c) => fact(h('span', 'pm-mix', ...(c.needs?.colours ?? []).map((x) => pic(shapeSvg(x)))), c.name, c.text))),
      h('p', 'pm-dim', 'Raise one weapon from each family in the pair to unlock their fusion card.'),
    ];
  }

  return {
    title: 'Guide',
    open(next) { chapter = next; },
    draw() {
      const tabs = h('div', 'pm-switch pm-chapters', ...CHAPTERS.map(([id, name]) => {
        const el = keyed(button(`pm-mode ${id === chapter ? 'on' : ''}`, () => { chapter = id; ctx.sound('tap'); ctx.toTop(); ctx.refresh(); }, name), `chapter-${id}`);
        el.setAttribute('aria-pressed', String(id === chapter));
        return el;
      }));
      return { body: [tabs, ...{ run, items, guns, cards }[chapter]()] };
    },
  };
}
