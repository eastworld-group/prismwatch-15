import { WEAPON_FAMILY } from '../../data/words';
import type { CardDef } from '../../contracts';
import { h, pic } from './dom';
import { cardPicture, renderName } from './pictures';

const old = import.meta.glob<string>('./renders/*.webp', { eager: true, query: '?url', import: 'default' });
const pixels = import.meta.glob<string>('./pixelcards/*.png', { eager: true, query: '?url', import: 'default' });

export function cardFiles(renders: Record<string, string>, cards: Record<string, string>) {
  const files = new Map<string, { src: string; pixel: boolean }>();
  for (const [path, src] of Object.entries(renders)) files.set(path.slice('./renders/'.length, -5), { src, pixel: false });
  for (const [path, src] of Object.entries(cards)) files.set(path.slice('./pixelcards/'.length, -4), { src, pixel: true });
  return files;
}

const files = cardFiles(old, pixels);
export const renderOf = (card: CardDef | null): string | undefined => card ? files.get(renderName(card))?.src : undefined;

// A pair can be composed directly from its two pixel-art weapons.
export function pairFaces(card: CardDef | null): string[] {
  if (card?.word !== 'Combo' || !card.needs?.weapons || renderOf(card)) return [];
  return card.needs.weapons.flatMap(w => files.get(w + '-' + WEAPON_FAMILY[w])?.src ?? []);
}

/** Keep the SVG until the picture loads. Pause chips use it for cards without pixel art. */
/** `form`: the weapon at one level, `lance-laser-4`. Without such a picture the card of the weapon stands in. */
export function art(def: CardDef | null, chip = false, form = ''): HTMLElement {
  const file = def && (files.get(form) ?? files.get(renderName(def))), flat = pic(cardPicture(def));
  if (!chip && !file) {
    const faces = pairFaces(def);
    if (faces.length === 2) return h('span', 'pw-art pw-duet', ...faces.map(src => {
      const image = h('img');
      image.alt = '';
      image.draggable = false;
      image.src = src;
      return image;
    }));
  }
  if (chip && !file?.pixel) return flat;
  const el = h('span', chip ? 'pw-card-thumb' : 'pw-art', flat);
  if (!file) return el;
  const img = h('img');
  img.alt = '';
  img.draggable = false;
  img.onload = () => {
    if (file.pixel) el.classList.add('pw-pixel-card');
    el.replaceChildren(img);
  };
  img.src = file.src;
  return el;
}

let started = false;
/** Fetches every picture ahead of the first choice, a few at a time. The browser keeps the files, nothing stays unpacked in memory. */
export function fetchRenders(): void {
  if (started) return;
  started = true;
  const left = Array.from(files.values(), (file) => file.src), next = () => {
    const src = left.pop();
    if (!src) return;
    const img = new Image();
    img.onload = img.onerror = next;
    img.src = src;
  };
  for (let i = 0; i < 4; i++) next();
}
