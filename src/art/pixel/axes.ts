import { SPRITES } from './manifest';
import type { PixelSprite } from './types';

/** Which way the weapon points in the upright drawings, in degrees from straight up, positive to the right. Measured along the barrel. */
const UPRIGHT: Readonly<Record<string, number>> = {
  c: 0,
  d: 6,
  'bram-stronghold': -14,
  'cosmo-bigbang': -15,
  'cosmo-sonic': -25,
  cosmo: -12,
  'hive-lightning': 9.5,
  'hive-storm': 8.5,
  hive: 9,
  'isla-aurora': 0,
  'isla-frost': -7,
  isla: -6,
  'juno-comet': -16,
  'juno-flame': -6.5,
  juno: -7.5,
  'legendary-bram-stronghold': -14,
  'legendary-cosmo-bigbang': -14,
  'legendary-cosmo-sonic': -25,
  'legendary-cosmo': -27,
  'legendary-hive-lightning': 11.5,
  'legendary-hive-storm': 4.5,
  'legendary-hive': 15,
  'legendary-isla-aurora': 0,
  'legendary-isla-frost': -6,
  'legendary-isla': -1.5,
  'legendary-juno-comet': -11,
  'legendary-juno-flame': 4,
  'legendary-juno': -12,
  'legendary-nix-void': 35,
  'legendary-rook-volcano': -14,
  'legendary-rook': -8,
  'mythic-cosmo': -17,
  'mythic-hive': 6,
  'mythic-isla': -2,
  'mythic-juno': 3.5,
  'mythic-rook': 0,
  'nix-void': 25,
  'plain-cosmo-ray': -12.5,
  'plain-cosmo-sonic': -18,
  'plain-hive-lightning': 19.5,
  'plain-hive-swarm': 8,
  'plain-isla-frost': -7,
  'plain-isla-prism': -7,
  'plain-juno-flame': -19,
  'plain-juno-laser': -24,
  'plain-nix-void': 21.5,
  'plain-rook-rocket': -6.5,
  'rook-volcano': -14.5,
  rook: -14,
};

const axes = new Map<string, number>();
const keyOf = (s: PixelSprite) => (s.muzzle ?? s.pivot).join() + ':' + s.box[2] + ':' + s.box[3] + ':' + (s.lens ?? []).join();
for (const [look, deg] of Object.entries(UPRIGHT)) for (const pose of ['^', '^!']) {
  const s = (SPRITES as Record<string, PixelSprite | undefined>)['rusty/' + look + pose];
  if (s) axes.set(keyOf(s), deg * Math.PI / 180);
}

/** In radians. Undefined where nothing was measured. A drawing keeps its marks when his gear is painted on it, so it is found by them. */
export const axisOf = (s: PixelSprite): number | undefined => axes.get(keyOf(s));
