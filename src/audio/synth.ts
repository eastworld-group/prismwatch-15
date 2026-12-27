import { rate } from './music';

export const loops = ['lance-laser', 'cryo-beam', 'scorch-jet', 'prism-splitter'] as const;

// Hz, length (ms), level (%), final Hz, breath (0..1), offset and attack (ms).
type Note = [number, number, number, number?, number?, number?, number?];
const chime = (notes: number[], step = 65, length = 340, level = 10, delay = 0) =>
  notes.map((f, i): Note => [f, length, level, f, 0, delay + i * step, 7]);
const blast = (ms: number, level: number): Note[] =>
  [[400, ms, level, 75, .43], [2600, ms * .74, level, 300, 1]];

// All display weapons, including variants that share a simulation id.
export const weapons = ['siege-rocket','boulder-thrower','lance-laser','scorch-jet','buzz-blade',
  'gravity-charge','seeker-missiles','arc-coil','prism-splitter','cryo-beam','great-saw',
  'wall-hammer','ray-gun','sonic-horn','big-bang'] as const;

const rings = [0,84,175].flatMap((t,i): Note[] => [
  [1050-i*145, 170, 8, 535-i*74, 0, t, 7], [3150-i*435, 140, 2, 1605-i*222, 0, t, 8],
]);
const horn: Note[] = [[179,410,10,194,0,0,47],[358,355,7,388,0,0,65],[537,320,4,582,0,0,77]];
function chest(rank: number): Note[] {
  const f = [294,370,440,587][rank]!;
  return [[620,70,12,260,.6],[410,165,15,158,.33,79],
    ...chime([1,1.5,2,2.5,3,4].slice(0,3+rank).map(r => f*r), 79, 445+rank*157, 9, 174),
    ...(rank >= 2 ? chime([f/2,f*.75], 30, 1020, 8, 248) : []),
    ...(rank === 3 ? chime([1760,1480,1175,2349], 91, 770, 5, 710) : [])];
}

const scores = {
  popgun: [[315, 104, 12, 142, .18], [1460, 27, 5, 490, .91]],
  thud: [[238, 610, 24, 68], [362, 370, 13, 157, .32, 12], [1910, 420, 15, 176, 1]],
  crack: [[4200, 83, 17, 1480, .9], [2470, 135, 10, 890, .35], [790, 182, 8, 275, .54, 19]],
  'seeker-missiles': [[360, 186, 10, 1360, .53], [1800, 220, 9, 350, 1]],
  'siege-rocket': [[190, 380, 15, 550, .6], ...blast(210, 10)],
  'boulder-thrower': [0,93,161,209].map((t,i): Note => [303+i*43,119,14-i*2,159,.31,t]),
  'great-saw': Array.from({length: 10}, (_,i): Note => [475-i*17,54,8,312-i*12,.29,24*i]),
  'wall-hammer': [[1360,69,13,330,.32], [246,216,10,175], ...chime([403,682,1156],9,340,6,102)],
  'ray-gun': rings, 'sonic-horn': horn,
  'big-bang': [...rings,...blast(660,13).map((n): Note => [n[0],n[1],n[2],n[3],n[4],202]),
    ...horn.map((n): Note => [n[0],n[1]*1.6,n[2],n[3],0,210,n[6]]),...chime([776,1164],42,680,5,305)],
  'rail-driver': [[2550, 61, 15, 190, .45], [730, 245, 7, 140], [3900, 180, 10, 450, 1, 29]],
  'arc-coil': [0, 39, 58, 103].map((t, i): Note => [1700, 51, 12, 300 + 230*i, .68, t]),
  // Steel leaving its sheath, then the ring of the saw.
  'buzz-blade': [[3300, 190, 9, 1250, .75], [980, 260, 8, 1480, .22, 18], [1960, 230, 4, 1760, 0, 30]],
  'gravity-charge': [[620, 400, 14, 74], [224, 470, 10, 143, .18, 48]],
  // The Power Shot: a deep push, and on the beat a bell on top.
  'power-shot': [[196, 420, 24, 62, .3], [2100, 190, 12, 300, 1], [520, 150, 10, 130, .2]],
  'power-gold': [[196, 460, 25, 62, .3], [2100, 190, 12, 300, 1], ...chime([880, 1319, 1760], 38, 420, 9, 10)],
  'power-hit': [[260, 480, 22, 58, .45], [2300, 340, 13, 220, 1]],
  'power-ready': chime([587, 988], 60, 210, 6),
  gold: [[1760, 95, 8, 1780]],
  threat: [0, 190].map((t): Note => [466, 170, 15, 440, .05, t]),
  courier: chime([988, 1175, 1480], 55, 190, 6),
  bomb: [...blast(900, 21), [230, 700, 22, 48, .3]],
  coins: chime([1319, 1760, 1568, 2093], 48, 300, 9),
  beacon: [[1480, 420, 13, 180, .35], ...chime([440, 659, 988], 45, 380, 9, 60)],
  hit: [[1880, 28, 4, 680, .52], [530, 57, 3, 280, .1, 4]],
  small: blast(135, 9), medium: blast(285, 13), large: blast(550, 18),
  // A casing cracks, drops in pitch and sheds a small metal chip.
  death: [[2180, 39, 6, 670, .72], [580, 150, 9, 128, .28, 5], [1320, 72, 3, 930, .1, 44]],
  wreckage: [[2260, 62, 8, 560, .74], [390, 245, 12, 96, .22],
    [1290, 93, 6, 750, .3, 46], [885, 106, 5, 330, .15, 98]],
  elite: [[830, 365, 13, 154], ...blast(390, 11), ...chime([587, 880], 60, 360, 8, 120)],
  core: chime([880, 1319, 1175]),
  'base-hit': [[322, 380, 17, 136, .2], [301, 420, 12, 128, 0, 85]],
  barrier: [[1175, 260, 9, 821], [587, 271, 8]],
  break: [[1410, 355, 14, 215, .55], ...chime([1175, 784, 466, 220], 43, 238)],
  barrage: [0, 77, 154, 231, 308].map((t, i): Note => [790+i*230, 295, 16, 130, .63, t]),
  overdrive: [[310, 158, 11, 96, .46], [147, 760, 14, 1175, .08, 0, 220], [220, 790, 10, 1760, 0, 0, 210]],
  swarm: Array.from({length: 12}, (_, i): Note => [273+i*50, 245, 7, 940-i*53, .2, i*39]),
  'deep-freeze': [[3800, 950, 12, 400, 1], ...chime([1760, 1480, 1319, 880, 740], 68, 820, 8)],
  bulwark: [...blast(320, 13), ...chime([220, 330, 440, 660], 49, 700)],
  eclipse: [[880, 840, 14, 165, 0, 0, 125], [165, 950, 13, 880, 0, 0, 360], [310, 280, 10, 74, .26, 330]],
  // Three rising pairs follow the three waves under the crescent.
  moonrise: [0, 120, 240].flatMap((delay, i): Note[] => {
    const f = [294, 440, 587][i]!;
    return [[f * .72, 460, 11, f, .05, delay, 32], [f * 2, 365, 6, f * 2, 0, delay + 34, 8]];
  }),
  'wave-start': chime([294, 440, 587], 83, 300, 8),
  'draft-open': chime([440, 659, 988], 48),
  pick: chime([659, 880], 55, 260),
  // Two sweeps converge, then a D add9 bell blooms with a high answering cascade.
  fusion: [[185, 355, 13, 880, .12, 0, 153], [1760, 350, 9, 880, 0, 0, 160],
    ...blast(460, 11).map((n): Note => [n[0], n[1], n[2], n[3], n[4], 252]),
    ...chime([294, 440, 587, 740, 880, 1319], 33, 1340, 9, 245),
    ...chime([1760, 1480, 1319, 1175, 1760], 89, 925, 6, 527)],
  'boss-mark': [[1140,112,17,1420],[1705,126,7,1840,0,28]],
  'boss-half': [[2200,330,15,194,.84],[1320,220,10,325,.58,82],...chime([440,311,220],103,465,12,105)],
  'boss-start': [[220, 970, 17, 145], [330, 890, 13, 217, .15, 133], ...blast(480, 12)],
  'boss-warning': [0, 143, 286].map((t): Note => [740, 132, 18, 988, 0, t]),
  stopped: chime([330, 494, 659, 988], 52, 402, 12),
  breach: [[550, 525, 18, 130, .16], ...blast(600, 14)],
  'boss-death': [...blast(1200, 22), [1480, 980, 16, 82, .38, 151],
    [650, 940, 21, 111, .68, 378], ...chime([294, 587, 880], 105, 1190, 10, 510)],
  win: chime([294, 370, 440, 587, 740, 880, 1175], 101, 861, 11, 225),
  loss: chime([440, 349, 330, 220], 190, 900, 12),
  tap: [[870, 68, 8, 620]], back: [[586, 119, 8, 292]],
  buy: chime([740, 988], 52, 242), refuse: [[246, 169, 9, 168, .23]],
  'level-up': chime([440, 554, 659, 880]), unlock: chime([587, 880, 740, 1175], 88, 620),
  merge: [[370, 230, 9, 740], [1110, 230, 9, 740], ...chime([740, 1109, 1480], 43, 450, 9, 140)],
  'chest-tremble': [0,105,192,265,323,366].map((t,i): Note => [212+i*25,78,8+i,150,.46,t]),
  crate: chest(0), 'chest-prime': chest(1), 'chest-legendary': chest(2), 'chest-mythic': chest(3),
  'item-look': [[950,144,9,290,.67],[296,415,9,592,0,62,75],...chime([592,888],43,660,10,226)],
  'world-reached': [...chime([294,440,440,466,440,349],152,675,11), ...chime([175,262,524],29,1070,8,766)],
  evolve: [[147, 710, 13, 587, .2, 0, 110], ...chime([294, 440, 587, 740, 880, 1175], 86, 990, 11, 220)],
  count: [[1319, 46, 5, 1570]],
} satisfies Record<string, Note[]>;

export type Effect = keyof typeof scores | typeof loops[number] | 'whistle';
export const effects = [...Object.keys(scores), ...loops, 'whistle'] as Effect[];

function random(seed: number) {
  return () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
}

// Mix partials into one buffer per cue or bar. No per-note audio nodes.
let table: Float32Array | undefined;
const makeWave = () => Float32Array.from({length: 16384}, (_, i) => {
  const p = 2 * Math.PI * i / 16384;
  return Math.sin(p) + .22 * Math.sin(2*p);
});

function mix(out: Float32Array, notes: Note[]) {
  const wave = table ??= makeWave();
  let seed = 407;
  // Read by index. Safari on the iPhone once threw "undefined is not a function" here while taking a note apart in a loop this busy.
  for (let k = 0; k < notes.length; k++) {
    const note = notes[k]!, hz = note[0], ms = note[1], level = note[2], end = note[3] ?? hz, air = note[4] ?? 0, delay = note[5] ?? 0, attack = note[6] ?? 2;
    const start = Math.round(delay * 24);
    const n = Math.min(out.length - start, Math.round(ms * 24));
    let phase = 0, noise = 0;
    for (let i = 0; i < n; i++) {
      const left = 1 - i / n;
      const hzNow = end + (hz - end) * left*left*left;
      phase += 16384 * hzNow / rate;
      const body = wave[phase & 16383]!;
      if (air) {
        seed = Math.imul(seed, 1664525) + 1013904223 | 0;
        noise += Math.min(1, hzNow / 3600) * (seed / 2147483648 - noise);
      }
      const gain = .01 * level * Math.min(1, i / (24 * attack)) * left * left;
      out[start+i] = out[start+i]! + gain * ((1-air)*body + air*noise*1.6);
    }
  }
  return out;
}

export function sound(key: Effect) {
  if (key in scores) {
    const notes = scores[key as keyof typeof scores] as Note[];
    const ms = Math.max(...notes.map(n => n[1] + (n[5] ?? 0)));
    return mix(new Float32Array(Math.ceil(ms * 24)), notes);
  }
  // Whole cycles per second so the loop point has no discontinuity.
  const rand = random(19);
  let wind = 0;
  return Float32Array.from({length: rate}, (_, i) => {
    const t = 2 * Math.PI * i / rate, s = Math.sin;
    wind += .28 * (rand()*2 - 1 - wind);
    switch (key) {
      case 'lance-laser': return .043*s(220*t + .6*s(440*t)) + .014*s(447*t);
      case 'prism-splitter': return .022*(s(523*t)+s(659*t+1.3*s(3*t))+s(784*t+1.6*s(4*t)));
      case 'cryo-beam': return .016*(s(880*t) + s(883*t) + .6*s(1319*t))*(.8+.2*s(5*t));
      case 'scorch-jet': return (.12*wind + .02*s(159*t))*(.8+.18*s(9*t));
      default: return .034*s(880*t + .55*s(6*t)) + .004*s(1760*t) + .009*wind;
    }
  });
}
