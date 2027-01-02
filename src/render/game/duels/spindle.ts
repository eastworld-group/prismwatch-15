// Hoist the egg rack, then let the weight pull it down.
export const spindle = (wind: number, recoil: number) => [0, -13 * wind + 7 * recoil] as const;
