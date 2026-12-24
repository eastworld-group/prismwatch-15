import type { StageDef, StageId, WaveShape } from '../contracts';

/**
 * When and where the machines of a wave come in. Their number and their points stay the same in every shape.
 * Ticks are counted from the start of the wave.
 */
export const RHYTHM = {
  /** Meteors and machines of up to `light` points come in short showers. The heavier ones keep an even pace. */
  rain: { light: 2, showers: 3, lasts: 110 },
  /** Rows across the whole field. */
  wall: { row: 6 },
  /** The heaviest go first, each with some others close behind, `delay` ticks apart. */
  convoy: { size: 6, spread: 90, delay: 24 },
  /** So many from one edge, then as many from the other. */
  pincer: { edge: 130, turn: 4 },
  /** A two-second pause, then a steady stream almost to the spawn cutoff. */
  silence: { wait: 120, lasts: 810 },
} as const;

const LETTERS: Readonly<Record<string, WaveShape>> = { r: 'rain', w: 'wall', c: 'convoy', p: 'pincer', q: 'silence' };

/** Three shapes that fit the place, the most frequent first. With a `!` the stage is built around the first one: that is one in each world. */
const PLACES = [
  // Last City, Threadmill Quay, Copper Flue, Forklight Bridge (from both banks), Glacier Exchange
  'rwc', 'rpw', 'cwr', 'p!rw', 'wcr',
  // Veto Spire, Silkline Junction, Cinder Basin (ore trains), Mirror Cut, Crownfall
  'wpc', 'rpw', 'c!wp', 'pwr', 'wcp',
  // Gold Avenue, Roof Orchard (falling fruit), Airship Harbour, Glass Arcade, Radio Palace
  'cpr', 'r!wp', 'cwq', 'wpr', 'qrp',
  // Sunset Cables, Frost Relay, Thunder Shelf, Black Squall (the calm before it), Sky Gate
  'prc', 'wcq', 'rqw', 'q!rw', 'wpc',
  // Cloud Canal, Pressure Hall (row after row, like its press), Coil Station, Mirror Cirrus, Cold Front
  'rcp', 'w!cr', 'prq', 'pwc', 'wqr',
  // Assembly Nine, Sun Smelter, Long Belt (one load after the other), Core Lift, First Machine
  'cwr', 'rqc', 'c!pr', 'pcw', 'wqp',
  // Moon Pier, Grey Quarry, Hollow Crater, Silver Mint, Quiet Exchange (nobody speaks, then everybody)
  'rcw', 'cwq', 'prw', 'rwp', 'q!pc',
  // Comet Junction (a shower of comets), Star Sea, Hammer Station, Echo Nebula, Dragon Roundhouse
  'r!pq', 'qpr', 'wcp', 'prq', 'cpw',
  // Mercury Lights, Venus Post (mail coaches), Red Tea Garden, Canal Harbour, Jupiter Works
  'pwr', 'c!rp', 'wcr', 'pcr', 'wrq',
  // Last Light, Bent Line (light from both sides), False Noon, The Long Express, High Noon
  'qrw', 'p!wq', 'wqc', 'cwp', 'qwc',
];

/** The shape of each wave of a stage. An even pace comes first and after each small boss, and silence before the last boss. */
export function rhythmOf(stage: StageId, waves: StageDef['waves']): WaveShape[] {
  const place = PLACES[stage - 1]!, [a, b, c] = Array.from(place.replace('!', ''), letter => LETTERS[letter]!);
  const turn = place.includes('!') ? [a!, b!, a!, c!] : [a!, b!, c!], shapes: WaveShape[] = [], late = waves.length - 1;
  let next = 0;
  for (let i = 0; i < waves.length; i++) {
    const even = i === 0 || i === late || (stage <= 3 && i < 3) || !!waves[i - 1]!.mini;
    if (even || i === late - 1) { shapes.push(even ? 'steady' : 'silence'); continue; }
    // Never the same twice in a row, so there is no silence right before the one that announces the boss. And a small boss never comes alone.
    const loud = i === late - 2 || !!waves[i]!.mini, shape = () => turn[next % turn.length]!;
    while (shape() === shapes[i - 1] || (loud && shape() === 'silence')) next++;
    shapes.push(shape());
    next++;
  }
  return shapes;
}

/** Endless goes round this list. */
export const ENDLESS_RHYTHM: readonly WaveShape[] = ['steady', 'rain', 'wall', 'convoy', 'pincer', 'rain', 'silence', 'wall', 'steady', 'pincer', 'convoy', 'rain', 'wall', 'silence', 'steady'];
