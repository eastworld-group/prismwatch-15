import { describe, expect, it } from 'vitest';
import { CARDS } from '../../data';
import { cardIcon } from './icons';
import { cardPicture, renderName } from './pictures';
import { cardFiles, pairFaces, renderOf } from './renders';
import { targetOf } from './preview';

describe('rendered cards', () => {
  it('prefers pixels by name and retains unmatched renders', () => {
    const files = cardFiles({ './renders/a.webp': 'old', './renders/b.webp': 'fallback' }, { './pixelcards/a.png': 'new' });
    expect(files.get('a')).toEqual({ src: 'new', pixel: true });
    expect(files.get('b')).toEqual({ src: 'fallback', pixel: false });
  });
  it('covers 153 picture names with renders or two distinct weapon faces', () => {
    expect(new Set(CARDS.map(renderName)).size).toBe(153);
    expect(CARDS.filter((c) => !renderOf(c) && new Set(pairFaces(c)).size !== 2).map((c) => c.id)).toEqual([]);
  });
  it('gives each plan and wreck offer its own art, icon and stable render name', () => {
    const cards = CARDS.filter((c) => c.visitor === 'planner' || c.visitor === 'wreck');
    for (const c of cards) expect(renderName(c)).toBe(c.id);
    expect(new Set(cards.map(cardPicture)).size).toBe(cards.length);
    expect(new Set(cards.map(cardIcon)).size).toBe(cards.length);
  });
  it('has distinct SVGs for each road and each spare, with stable road filenames', () => {
    const specials = CARDS.filter((c) => c.spare || c.effect.kind === 'road');
    for (const c of specials) {
      if (c.effect.kind === 'road') expect(renderName(c)).toBe(`road-${c.effect.road}`);
      expect(cardPicture(c)).toContain('<svg');
    }
    expect(new Set(specials.map(cardPicture)).size).toBe(specials.length);
  });
  it('never shows two cards with the same word, picture and weapon', () => {
    const faces = CARDS.map((c) => `${c.word} ${targetOf(c)} ${renderName(c)}`);
    expect(faces.filter((f, i) => faces.indexOf(f) !== i)).toEqual([]);
  });
});
