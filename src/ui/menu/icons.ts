import type { CrateId } from '../../contracts';

/**
 * Icons on a 32 grid, in the materials of ../game/icons.ts: b worn bone, o ochre, s steel, d dark gap, w hot white, e energy.
 * One more here: t is the paint of the item's tier, from --t.
 */
const svg = (inner: string, box = '0 0 32 32') => `<svg viewBox="${box}" focusable="false">${inner}</svg>`;
const p = (cls: string, d: string) => `<path class="${cls}" d="${d}"/>`;
const line = (cls: string, d: string, w: number) => `<path class="${cls}l" stroke-width="${w}" d="${d}"/>`;
const disc = (cls: string, x: number, y: number, r: number) => `<circle class="${cls}" cx="${x}" cy="${y}" r="${r}"/>`;

export const COIN = svg(disc('o', 16, 16, 14) + `<circle class="coin-rim" cx="16" cy="16" r="10.500"/>` + p('w', 'M16 8.500 22.500 20.500H9.500Z') + p('o', 'M16 13 19 18.500H13Z'));
export const MERGE = svg(p('t', 'M4 3H12V11H4ZM20 3H28V11H20ZM12 14H20V6H12Z') + p('b', 'M14.500 16H17.500V20H22L16 26 10 20H14.500Z') + p('e', 'M8 27H24V31H8Z'));
export const PATROL = svg(line('s', 'M3 25C9 14 13 28 18 17S26 9 28 6', 3) + p('b', 'M24 2H31V9Z') + disc('e', 4, 25, 3.5) + disc('b', 14, 21, 2));
/** The lid is a group of its own, so it can fly off. */
const crate = (paint: string, band: string, mark: string) => svg(
  `<g class="crate-box"><path fill="#0c1c21" d="M8 44H112V98L104 106H16L8 98Z"/><path fill="${paint}" d="M12 48H108V96L102 102H18L12 96Z"/><path fill="#0c1c21" opacity=".28" d="M12 84H108V96L102 102H18L12 96Z"/>`
  + `<path fill="${band}" d="M22 48H36V102H22ZM84 48H98V102H84Z"/><path fill="#0c1c21" d="M27 58H31V62H27ZM27 88H31V92H27ZM89 58H93V62H89ZM89 88H93V92H89Z"/><path fill="#0c1c21" d="M44 60H76V92H44Z"/>${mark}</g>`
  + `<g class="crate-lid"><path fill="#0c1c21" d="M10 22 18 14H102L110 22V48H4V30Z"/><path fill="${band}" d="M13 24 20 18H100L107 24V44H8V31Z"/><path fill="#fff6de" opacity=".35" d="M20 18H100L103 21H17Z"/><path fill="${paint}" d="M36 18H84V44H36Z"/><path fill="#0c1c21" d="M50 34H70V56H50Z"/><path class="e" d="M55 39H65V51H55Z"/></g>`, '0 0 120 112');
export const CRATE_ART: Readonly<Record<CrateId, string>> = {
  salvage: crate('#6d8388', '#d5c8a3', '<path fill="#8fa5a9" d="M49 84 58 75A8 8 0 0 1 68 65L64 70 66 74 71 73 73 69A8 8 0 0 1 63 80L54 89Z"/>'),
  star: crate('#7a2f6b', '#ffd36b', '<path fill="#fff1b8" d="M60 58 64 70 77 70 67 78 71 90 60 83 49 90 53 78 43 70 56 70Z"/>'),
  prime: crate('#5b4a8f', '#e4b672', '<path fill="#b98bff" d="M60 63 73 76 60 89 47 76Z"/><path fill="#efe2ff" d="M60 63 66.500 76 60 89 53.500 76Z"/>'),
};

/** The stamped outlines stay visible until the place has an item. */
export const EMPTY = {
  gun: 'M4 11H25V17H14L11 26H5L8 17H4ZM25 9H29V19H25',
  pack: 'M6 28V9H26V28ZM11 9V4H21V9M10 16H22V23H10Z',
  armour: 'M4 7 11 4 16 10 21 4 28 7 25 22 16 28 7 22ZM8 14 16 18 24 14',
  core: 'M5 10 16 4 27 10V22L16 28 5 22ZM17 9 12 17H20L15 23',
  helmet: 'M4 21V12L11 5H21L28 12V21L20 26H12ZM4 14H28M11 15V19M21 15V19',
  glove: 'M8 26 3 17 7 14 10 17V7H15V4H20V6H25V10H29V19L24 26ZM15 7V14M20 6V14M25 10V15',
};
export const emptyIcon = (slot: keyof typeof EMPTY) => svg(line('s', EMPTY[slot], 2));
