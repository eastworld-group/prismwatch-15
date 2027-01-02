import { visibleGear } from '../../art/equipment';
import { FINISH } from '../../render/game/finish';
import { MOODS, type CharacterArt, type Mood } from '../../contracts/art';
import type { GunId, HeroRank, ItemKey, ItemTier, Outfit, SetId } from '../../contracts';
import { itemKey } from '../../data';
import { iconOf, lookOf, opalOf } from '../../art/pixel/looks';
import { SPRITES } from '../../art/pixel/manifest';
import { getHeroArt, getItemArt, getOutfitArt } from '../../art/registry';
import { getHelperArt } from '../../art/steam/helpers';
import { sortedParts, svgDataUri, toSvg, wrapSvg } from '../../art/svg';
import { h, pic } from '../game/dom';
import { ICONS } from '../game/icons';
import { tierOf, tierBadge, starMark } from './inventory';
import { pixelRusty } from './pixelRusty';
import { still as sprite, symbol } from './sprite';

let serial = 0;

/** Item gradients are local to a drawing, even when two copies meet in a merge. */
function itemPicture(key: ItemKey) {
  const [kind = '', tier] = key.split(':'), name = iconOf(kind, Number(tier)), older = () => pic(`<svg viewBox="0 0 100 100" focusable="false">${getItemArt(key, `item-${++serial}`)}</svg>`);
  return name ? sprite(name, '', older) : older();
}

export function itemArt(key: ItemKey, sleeping = false, stars = 0): HTMLElement {
  const tier = tierOf(key);
  const el = h('span', 'pm-item', rim(tier), itemPicture(key), h('strong', 'pm-letter', tierBadge(tier) + starMark(stars)),
    sleeping ? h('span', 'pm-sleep-mark', symbol('lock', ICONS.padlock)) : null);
  el.dataset['tier'] = String(tier);
  return el;
}

function rim(tier: ItemTier) {
  const look = FINISH[tier], edge = h('span', 'pm-rim');
  edge.setAttribute('aria-hidden', 'true');
  edge.dataset.edge = look.edge;
  edge.style.setProperty('--lustre', String(look.light));
  if (tier >= 6) edge.append(h('i'));
  return edge;
}

/** Avoid retaining tiles from previous sheets, including detached bag pages
 * that can be inserted again. Only animate visible edges and halos. */
export function watchFinishes(root: HTMLElement) {
  if (typeof IntersectionObserver === 'undefined') return;
  const observer = new IntersectionObserver(entries => {
    for (const e of entries) e.target.classList.toggle('lit', e.isIntersecting);
  });
  const selector = '.pm-rim:has(i),.pm-aura,.pm-shot-sample,.pm-pattern,.pm-tracers';
  function update(nodes: NodeList, added: boolean) {
    for (const node of nodes) if (node instanceof HTMLElement) {
      const watch = (el: Element) => added ? observer.observe(el) : observer.unobserve(el);
      if (node.matches(selector)) watch(node);
      node.querySelectorAll(selector).forEach(watch);
    }
  }
  new MutationObserver(records => {
    for (const r of records) { update(r.removedNodes, false); update(r.addedNodes, true); }
  }).observe(root, { childList: true, subtree: true });
}

/** A weapon preview without a tier badge. */
export function gunArt(gun: GunId, tier: ItemTier): HTMLElement {
  const art = h('span', 'pm-item pm-gun-art', rim(tier), itemPicture(itemKey(gun, tier)));
  art.dataset.tier = String(tier);
  return art;
}

const uris = new Map<string, string>();
function still(draw: typeof getHeroArt, kind: string, set: SetId, rank: HeroRank, silhouette: boolean): HTMLImageElement {
  const key = `${kind}-${set}-${rank}-${silhouette}`, el = h('img', `pm-portrait ${kind}${silhouette ? ' pm-shadow' : ''}`);
  if (!uris.has(key)) uris.set(key, svgDataUri(toSvg(draw(set, rank), { silhouette })));
  el.src = uris.get(key)!;
  el.alt = '';
  el.draggable = false;
  return el;
}

/** Rusty in the suit of a set. */
export const portrait = (set: SetId, rank: HeroRank, silhouette = false): HTMLElement => {
  const older = () => still(getHeroArt, 'pm-suit', set, rank, silhouette);
  return silhouette ? older() : sprite(`rusty/${set}`, 'pm-portrait', older);
};
/** The small robot that flies beside him. */
export const helper = (set: SetId, rank: HeroRank, silhouette = false): HTMLElement => sprite(`helper-big/${set}`, `pm-portrait pm-helper ${silhouette ? 'pm-shadow' : ''}`, () => still(getHelperArt, 'pm-helper', set, rank, silhouette));

/** Move each drawing around its own joints. A second Rusty can stand in front of the first. */
export function living(outfit: Outfit, className = '', tier = outfit.costume ?? outfit.items.gun?.tier): HTMLElement {
  const look = lookOf(outfit);
  function surround(el: HTMLElement) {
    if (tier && tier >= 7) {
      const aura = h('span', 'pm-aura', h('i'), h('i'), h('i'));
      aura.dataset.edge = FINISH[tier].edge;
      aura.dataset.side = pointsRight(outfit) ? 'right' : 'left';
      el.append(aura);
    }
    return el;
  }
  const older = () => surround(moving(getOutfitArt(outfit), className));
  return look ? surround(pixelRusty(look, className, older, opalOf(outfit, look), visibleGear(outfit))) : older();
}

/** Whether he holds his weapon to the right. */
export const pointsRight = (outfit: Outfit): boolean => SPRITES[lookOf(outfit) ?? '']?.faces === 1;

/** The helper in flight. Without a mood it looks about, blinks and smiles on its own. */
export function flying(set: SetId, rank: HeroRank, mood?: Mood): HTMLElement {
  return sprite(`helper-big/${set}`, 'pm-living pm-flying pm-sprite-fly', () => drawn(set, rank, mood));
}

function drawn(set: SetId, rank: HeroRank, mood?: Mood): HTMLElement {
  const art = getHelperArt(set, rank), { faces } = art, el = moving(!faces ? art : { ...art, parts: art.parts.map(p => p.name !== 'head' ? p
    : { ...p, svg: MOODS.map(m => `<g data-mood="${m}">${faces[m]}</g>`).join('') }) }, 'pm-flying');
  if (mood) el.dataset.mood = mood;
  return el;
}

function moving(art: CharacterArt, className: string): HTMLElement {
  const id = `living-${++serial}`;
  const parts = sortedParts(art).map((p) => `<g data-part="${p.name}" style="transform-origin:${p.pivot.x}px ${p.pivot.y}px${p.blend === 'add' ? ';mix-blend-mode:screen' : ''}">${p.svg}</g>`);
  const el = h('span', `pm-living ${className}`);
  el.dataset.base = art.motion?.base ?? 'stand';
  el.dataset.wings = art.motion?.wings ?? 'still';
  el.style.setProperty('--weight', String(art.motion?.weight ?? 1));
  el.innerHTML = wrapSvg(parts.join('').replaceAll(`${art.id}-`, `${id}-`), Math.max(0, ...art.parts.map(p => p.bleed ?? 0)));
  el.setAttribute('aria-hidden', 'true');
  return el;
}
