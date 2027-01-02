// The live cable pulls taut. The heads collide on a short.
export const split = (wind: number, recoil: number) => [14 * wind - 7 * recoil, -7 * wind] as const;
