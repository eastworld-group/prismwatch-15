import { WEAPONS } from './manifest';
import { bodies } from './rocketStart';

const enamel: Record<string, string> = {
  laser:'#24e7da', flame:'#ff732f', comet:'#ffe999', blade:'#ff4c8c', void:'#ab65ff', doom:'#ff394d',
  boulder:'#e39a61', volcano:'#ff5927', swarm:'#f9ba26', lightning:'#58d3ff', storm:'#897bff',
  frost:'#75dbff', prism:'#84fff8', aurora:'#6cfaca', saw:'#e26535', hammer:'#ffd89b', stronghold:'#ff974a',
  ray:'#c477fc', sonic:'#ff73ec', bigbang:'#fab5ff', popgun:'#ccb8a8', rocket:'#ff5e27',
};
export function barrelOf(name: string) {
  const [set, model] = name.slice(6).replace(/^(plain|legendary|mythic)-/,'').split('-');
  return model ?? WEAPONS[set!]?.[0] ?? 'popgun';
}

// The five aims have fixed sockets. Rasterise the metalwork once per outfit,
// in whole texels, leaving the trigger, both hands and the sleeve intact.
export function mountBarrel(c: CanvasRenderingContext2D, index: number, model: string, tier: number) {
  if (model === 'rocket' && tier < 4) return;
  const [x,y] = bodies[index]!.muzzle;
  const angle = [1.02,.67,.03,-.67,-1.02,1.02,.67,.03,-.67,-1.02,.86,.83,.65,.71,.72,.86,.92,.98,1.15,1.21][index]!;
  const sn = Math.sin(angle), cs = Math.cos(angle), hot = index >= 5 && index < 10;
  const black = '#1b1020', shadow = '#43303a', steel = '#82777a', white = '#fff7d9';
  const accent = enamel[model]!, trim = tier >= 9 ? '#a1fff7' : tier >= 7 ? '#ffc74f' : tier >= 4 ? '#e4c28a' : '#beb3a9';
  const lit = hot ? white : accent;
  function pixel(u: number, v: number): string {
    const a = Math.abs(v), r = Math.hypot(u-5,v);
    const metal = v < -3 ? trim : v < 0 ? steel : v < 3 ? shadow : black;
    const hub = r < 2 ? white : r < 4 ? lit : r < 5 ? black : r < 6 ? trim : shadow;
    const band = u === 12 || tier >= 4 && u === 10 || tier >= 7 && u === 8;
    if (u >= 8 && u <= 16 && a <= 6) {
      if (band) return a === 6 ? black : u === 10 ? accent : trim;
      if (u > 11) return a < 2 ? accent : a >= 5 ? black : metal;
    }
    switch (model) {
      case 'blade': case 'saw': case 'doom': {
        const tooth = Math.cos(Math.atan2(v,u-5) * (model === 'saw' ? 12 : 6));
        if (r > 10 + tooth * 1.4) break;
        if (r > 9 + tooth * 1.4) return black;
        if (r > 7) return v < 1 ? white : trim;
        if (model === 'blade' && r > 4 && tooth < -.24) return black;
        return r > 5 && model !== 'saw' ? accent : hub;
      }
      case 'hammer': case 'stronghold':
        if (u < -1 || a > 11 || u > 10 || (a < 8 && u < 1)) break;
        return a === 11 || u === -1 || u === 10 ? black : a >= 8 ? trim : a === 6 ? accent : hub;
      case 'swarm': case 'volcano': case 'rocket':
        if (u < -2 || a > 8 || u > 12) break;
        if (model === 'swarm' && u <= 4) {
          const port = Math.hypot(u-1,a-4);
          return port < 2 ? lit : port < 3 ? black : trim;
        }
        if (u < 4) return a > 6 || u === -2 ? trim : hot ? lit : black;
        return a > 7 ? black : u === 5 || u === 7 && model === 'volcano' ? accent : metal;
      case 'sonic': case 'flame':
        if (u < -1 || u > 11 || a > Math.max(4,9-u)) break;
        return u === -1 || u === 2 ? trim : u < 2 ? lit : u % 3 ? metal : accent;
      case 'void': case 'bigbang': case 'boulder': case 'comet':
        if (r > 10) break;
        if (r > 9) return black;
        if (r > 7) return trim;
        if (model === 'boulder') return u + v < 3 ? trim : v > 1 ? shadow : steel;
        return r < 2 ? white : r < 5 ? lit : model === 'void' ? black : shadow;
      case 'prism': case 'frost': case 'aurora':
        if (u < -5 || u > 12 || a > 8 || a > (u+6)*.75) break;
        if (model === 'aurora' && a > 5) return trim;
        if (model === 'frost' && a > 3 && u < 5) return '';
        return u > 7 ? metal : v === 0 || v === -3 ? white : v < 0 ? lit : '#3285a9';
      case 'lightning': case 'storm':
        if (a > 8 || u > 11 || u < -2) break;
        if (a >= 5) return u < 1 ? lit : a === 8 ? black : trim;
        if (u < 5 && model !== 'storm') break;
        return a < 2 ? lit : shadow;
      default:
        if (u < 0 || u > 11 || a > (model === 'popgun' ? 3 : 5)) break;
        if (a === 5) return black;
        if (model === 'ray' && u % 4 === 0) return trim;
        return a <= 1 ? lit : u < 2 || u === 6 ? trim : metal;
    }
    return '';
  }
  // A one-pixel keyline is enough to separate the barrel from a bright sky.
  for (let j=-17;j<=22;j++) for (let i=-22;i<=22;i++) {
    const u = Math.round(i*sn+j*cs), v = Math.round(i*cs-j*sn);
    if (u < -11 || u > 16 || Math.abs(v)>12) continue;
    const color = pixel(u,v) || ((pixel(u-1,v) || pixel(u+1,v) || pixel(u,v-1) || pixel(u,v+1)) ? black : '');
    if (color) { c.fillStyle=color; c.fillRect(x+i,y+j,1,1); }
    else if (u < 13) c.clearRect(x+i,y+j,1,1);
  }
}
