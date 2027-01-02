// Compress the bellows, then kick up as the vent blows back.
export const kiln = (wind: number, recoil: number) => [0, -6 * wind - 15 * recoil] as const;
