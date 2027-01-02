// Slide open the two shutters, jam halfway if the fans seize.
export const hail = (wind: number, recoil: number) => [21 * wind + 8 * recoil, 5 * recoil] as const;
