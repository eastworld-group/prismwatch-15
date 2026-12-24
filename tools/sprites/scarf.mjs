// node tools/sprites/scarf.mjs — rebuild only the loose cloth, independently of the locked sheets.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { frameOf, FRAMES } from '../../src/art/pixel/scarf.ts';

const require = createRequire(import.meta.url);
const { PNG } = createRequire(require.resolve('playwright-core/package.json'))('./lib/utilsBundle.js');
const atlas = new PNG({ width: FRAMES * 76, height: 648 });
// Ink, underside, shadow and lit red sampled from the old tails.
const palette = [0x060405ff, 0x7b121bff, 0xa0021bff, 0xf91f31ff, 0xff604aff];
function ribbon(size, side, wind, tick, back) {
  const f = frameOf(size, side, wind, tick);
  const unit = size === 1 ? 1 : 1.78;
  const length = Math.round((back ? 28 : 35) * unit);
  const cloth = [];
  for (let i = 0; i < length; i++) {
    const t = i / length, u = i / (35 * unit);
    // A crest travels past the knot. The shorter, sheltered end trails the
    // long one, with a little more gravity and a separate ripple at its tip.
    const phase = 2 * Math.PI * tick / FRAMES - 6.35 * u - (back ? 0.38 : 0) - t * t * .38;
    const swell = Math.sin(phase) + .13 * Math.sin(2 * phase + .7);
    const lift = [2, -1, -5][wind] * u - 3 * Math.sin(Math.PI * u);
    const wave = [3.6, 4.7, 5.6][wind] * (.82 * u + .18 * u * u) * swell;
    const billow = [2.8, 1.5, 0][wind] * Math.sin(Math.PI * u) * Math.min(1, 2 * u);
    const middle = ((lift + wave) * Math.min(1, .2 + 1.5 * u) - billow + (back ? 11 * t : 0)) * unit;
    const turn = Math.cos(phase + .5);
    const width = (back ? 4.6 : 5.7) * unit * (1 - .12 * t - .12 * turn * t);
    const top = Math.round(middle - width / 2), bottom = Math.round(middle + width / 2);
    for (let j = top; j < bottom; j++) {
      const v = (j + .5 - top) / (bottom - top);
      if (length - i <= unit * (v > .68 ? 1 : v > .35 ? 2.6 : 0)) continue;
      const shade = turn + .8 * v;
      const color = shade > 1.15 ? 1 : shade > .56 || v > .76 ? 2 : v < .23 && turn < -.32 ? 4 : 3;
      cloth.push([i, j, back ? Math.max(1, color - 1) : color]);
    }
  }
  const put = (i, j, c) => {
    const x = f.knot + side * i, y = f.row + j;
    if (x < 0 || x >= f.w || y < 0 || y >= f.h) throw Error('outside frame');
    atlas.data.writeUInt32BE(palette[c], 4 * ((f.y + y) * atlas.width + f.x + x));
  };
  for (const [i, j] of cloth) {
    put(i - 1, j, 0); put(i + 1, j, 0); put(i, j - 1, 0); put(i, j + 1, 0);
  }
  for (const pixel of cloth) put(...pixel);
}
for (const size of [1, 2]) for (const side of [-1, 1]) for (const wind of [0, 1, 2])
  for (let tick = 0; tick < FRAMES; tick++) for (const back of [true, false]) ribbon(size, side, wind, tick, back);
writeFileSync(new URL('../../src/art/pixel/scarf.png', import.meta.url), PNG.sync.write(atlas, { deflateStrategy: 0 }));
