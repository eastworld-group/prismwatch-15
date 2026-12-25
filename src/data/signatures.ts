import type { SetId } from '../contracts';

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
  tracer: 5, returnAt: 9, markDelay: 112, travel: 60, markSeconds: 0.15, returnSeconds: 0.12,
  wing: 68, tracerCap: 3, returnWidth: 10,
  from: 6, finish: 7, every: 240, delay: 48, seconds: [0.18, 0.15], cap: 5,
  width: 14, flank: 78, shell: 89, chain: 4, link: 215, freeze: 20, ice: 98,
  pull: 30, well: 78, nova: 183, mend: 4, max: 16, fan: 0.65,
} as const;
