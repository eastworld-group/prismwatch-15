/** The robot's big shot, and the things only it can stop. */
export const POWER = {
  /** Ticks from empty to full. */
  charge: 300,
  /** Ticks between choosing a target and the shot, so it can be seen coming. */
  windup: 22,
  /** Every one of this number is golden. */
  golden: 3,
  /** It waits for a bomb this far down, or a crowd of `crowd` machines within `near`. After `patience` ticks any machine will do. */
  low: 150, crowd: 4, near: 100, patience: 150,
  perfect: { damage: 1.75, radius: 1.25, refund: 0.35 },
  /** Every machine a shot destroys gives back this share of the charge, up to `refundMax`. */
  refund: 0.04, refundMax: 0.4,
  /** A stunned boss takes this much more. */
  stunned: 2,
  /** `seconds`: how many seconds of all weapons together one hit is worth. */
  ball: { seconds: 1.6, radius: 80, body: 15, speed: 24 },
  rocket: { seconds: 1.3, radius: 115, body: 16, speed: 20 },
  beam: { seconds: 1.6, radius: 24 },
  disc: { seconds: 1, radius: 40, speed: 17, turnAt: 46 },
  /** The robot's skill also lands somewhere. */
  drop: { seconds: 2.2, starter: [1.1, 1.65], radius: 130 },
  /** How many close enemies justify spending the automatic skill. */
  pressure: { barrage: 6, swarm: 5, overdrive: 4, eclipse: 5, bulwark: 4, 'deep-freeze': 4, moonrise: 5 },
} as const;

export const THREATS = {
  radius: { bomb: 25, courier: 24, beacon: 27 },
  /** Units a tick. A bomb needs about 10 seconds to reach the city. */
  bombFall: 1.45, courierSpeed: 1.9, beaconTicks: 1500,
  /** Share of full city health one bomb takes. */
  bombHit: 0.045,
  /** Shot down, it goes off among the machines around it. */
  bombSeconds: 2.5, bombRadius: 112,
  courierCoins: 6, courierPick: 0.5,
  beaconShield: 0.65,
  /** Bombs on each wave of 15, and the waves the other two come on. The boss wave throws one every `bossEvery` ticks. */
  bombs: [0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 1, 2, 1, 0],
  couriers: [3, 6, 9, 13],
  beacons: { first: [8, 12], later: [4, 8, 11, 14] },
  bossEvery: 660,
} as const;
