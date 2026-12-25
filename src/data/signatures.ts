import type { GunId, SetId } from '../contracts';

/** A repeatable change of firing pattern for each weapon family, including its combined gun. */
export const SIGNATURES = {
  rook:  { name: 'Sky mortar', ss: 'A shell drops from above your target.', sss: 'Two more shells land on its flanks.', tint: 0xff973e },
  juno:  { name: 'Crossfire', ss: 'A side cannon pierces your target.', sss: 'The opposite cannon cuts back through the pack.', tint: 0xff556a },
  nix:   { name: 'Scissor', ss: 'A horizontal blade cuts through a row.', sss: 'A second blade slices down the column.', tint: 0xc193ff },
  hive:  { name: 'Live wire', ss: 'Lightning links up to four machines.', sss: 'The current runs back through the survivors.', tint: 0x54ffbc },
  isla:  { name: 'Ice lens', ss: 'A cold pulse freezes a cluster.', sss: 'Three piercing rays split from the ice.', tint: 0x69deff },
  bram:  { name: 'Shield forge', ss: 'A wall cannon sweeps the lowest row.', sss: 'The return sweep also repairs your barrier.', tint: 0xffca54 },
  cosmo: { name: 'Supernova', ss: 'A gravity ring pulls a pack together.', sss: 'A larger shockwave bursts from the centre.', tint: 0x87acff },
} as const satisfies Record<SetId, { name: string; ss: string; sss: string; tint: number }>;

// At 4× one pattern per real second. One hit per phase per machine, even at an intersection.
export const PATTERN = {
  legendary: 8, relaySeconds: 0.12, relayRange: 265, relayWidth: 38, relayCap: 2,
  tracer: 5, returnAt: 9, markDelay: 112, travel: 60, markSeconds: 0.15, returnSeconds: 0.12,
  wing: 68, tracerCap: 3, returnWidth: 10,
  from: 6, finish: 7, every: 240, quickCycle: 180, delay: 48, seconds: [0.18, 0.15], cap: 5,
  width: 14, flank: 78, shell: 89, chain: 4, link: 215, freeze: 20, ice: 98,
  pull: 30, well: 78, nova: 183, mend: 4, max: 16, fan: 0.65,
} as const;

// Each weapon turns its family's first attack into a different second strike.
// Keep preview text and the simulation keyed to the same build.
export const FINISHERS = {
  'rook-0': ['Twin craters', 'Shells hit both flanks.'],
  'rook-1': ['Rockslide', 'A rock sweeps the row and bursts on the target.'],
  'rook-2': ['Caldera', 'Three eruptions climb the column.'],
  'juno-0': ['Backlight', 'A piercing beam cuts back from the opposite corner.'],
  'juno-1': ['Fire bloom', 'A flame front bursts into a wide fan.'],
  'juno-2': ['Solar cross', 'Two lances cross at the impact point.'],
  'nix-0': ['Guillotine', 'A blade drops through the entire column.'],
  'nix-1': ['Undertow', 'A gravity pulse drags nearby machines into the cut.'],
  'nix-2': ['Razor X', 'Two diagonal blades shear through a group.'],
  'hive-0': ['Hornets', 'Side pods hunt up to three survivors.'],
  'hive-1': ['Backflash', 'Lightning retraces the chain through survivors.'],
  'hive-2': ['Thunderhead', 'Linked targets call down lightning from above.'],
  'isla-0': ['Refraction', 'Three piercing ice rays split from the lens.'],
  'isla-1': ['Cold front', 'A second freezing pulse spreads farther.'],
  'isla-2': ['Winter sun', 'Five rays spread through a frozen pack.'],
  'bram-0': ['Return saw', 'A second sweep repairs the barrier.'],
  'bram-1': ['Anvil', 'A hammer bursts on the front line and repairs the barrier.'],
  'bram-2': ['Battlements', 'Twin sweeps guard the front and repair the barrier.'],
  'cosmo-0': ['Red giant', 'A second ring expands around the first.'],
  'cosmo-1': ['Resonance', 'Two sound pulses split across the row.'],
  'cosmo-2': ['Event horizon', 'A shockwave and a vertical ray split the pack.'],
} as const satisfies Record<GunId, readonly [string, string]>;

export const LEGENDARY = [
  ['Rail split', 'The lead shot pierces up the column.'],
  ['Relay', 'Shots bounce to nearby enemies.'],
  ['Sky hunter', 'A sky lance targets the toughest unmarked enemy.'],
] as const;

export const STARBURST = {
  rook: 'Blasts both flanks.',
  juno: 'Fires from both corners.',
  nix: 'Cuts a cross through the field.',
  hive: 'Strikes two flanking columns.',
  isla: 'Freezes the blast zone.',
  bram: 'Reinforces the city barrier.',
  cosmo: 'Pulls distant enemies in.',
} as const satisfies Record<SetId, string>;

export const EVOLUTION = {
  bloom: 130, rise: 109, orbit: 105, double: 47, frost: 130, reach: 185,
  interval: 3, crown: 148, bonus: 0.09, spread: 0.38, pods: 3,
} as const;

// The opening stroke and the next unlock share a key across the item sheet and combat.
export const OPENERS = {
  'rook-0': ['Sky mortar', 'A shell drops on the target.'],
  'rook-1': ['Rolling thunder', 'A boulder ploughs up the lane and bursts.'],
  'rook-2': ['Fault line', 'Two vents erupt on either side of the target.'],
  'juno-0': ['Crossfire', 'A side laser pierces the target.'],
  'juno-1': ['Fire fork', 'Two flames spread behind the impact.'],
  'juno-2': ['Meteor', 'A diagonal lance explodes on impact.'],
  'nix-0': ['Scissor', 'A blade cuts through the whole row.'],
  'nix-1': ['Sinkhole', 'A heavy pulse pulls a wide group together.'],
  'nix-2': ['Reaper', 'A gravity well pulls enemies into a blade sweep.'],
  'hive-0': ['Live wire', 'A chain hunts four nearby machines.'],
  'hive-1': ['Fork lightning', 'Bolts jump out from the first target.'],
  'hive-2': ['Storm net', 'Two wall pods alternate fire on linked targets.'],
  'isla-0': ['Ice lens', 'A cold pulse freezes a cluster.'],
  'isla-1': ['Ice spear', 'A freezing beam pierces the entire column.'],
  'isla-2': ['Polar arc', 'Twin ice beams converge and freeze a cluster.'],
  'bram-0': ['Saw trap', 'A saw sweeps the front row and bursts.'],
  'bram-1': ['Portcullis', 'Wall guns converge on the front threat.'],
  'bram-2': ['Rampart', 'A wall sweep and a vertical saw cross at the front.'],
  'cosmo-0': ['Supernova', 'A gravity ring draws in a pack.'],
  'cosmo-1': ['Sonic boom', 'A wide pressure wave bursts across the row.'],
  'cosmo-2': ['Binary star', 'Two gravity rings pull enemies towards the impact.'],
} as const satisfies Record<GunId, readonly [string, string]>;
