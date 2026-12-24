import type { Pose } from '../../art/pixel/pose';
import type { PixelSprite } from '../../art/pixel/types';

// Start times in a 40 second round. The gap across the seam is eight seconds.
const starts = [7, 15, 24, 30, 39];
const jump = [0, 0, 4, 8, 10, 9, 6, 2, 0, 0, 0];

export function idle(look: PixelSprite, size: number, time: number, tap: number) {
  const faces = look.faces ?? -1;
  const breath = Math.cos(time * 1.86), weight = Math.sin(time * .83);
  const pose: Pose = {
    down: Math.round(size * (1 - breath)), head: 0, lean: Math.round(1.5 * size * weight),
    hip: Math.round(size * weight), hop: 0, landed: 9, gust: 0,
  };
  let shine = 0;
  // Restart the quiet interval after a tap, even if it cut a gesture short.
  const t = (tap < 0 ? time : time - tap) % 40, gesture = starts.findIndex(start => t >= start && t < start + 1);
  const beat = Math.floor(12 * (t - (starts[gesture] ?? 0)));
  if (time - tap < 1) {
    const i = Math.floor(12 * (time - tap));
    pose.hop = (jump[i] ?? 0) * size;
    pose.down = (i < 2 || i === 8 ? 2 : i === 9 ? 1 : 0) * size;
    pose.gust = pose.hop ? 3 * size : 0;
  } else if (gesture === 0 && look.lens) {
    shine = [0, 1, 2, 3, 2, 1][beat] ?? 0;
  } else if (gesture === 1) {
    pose.gust = ([1, 2, 3, 4, 5, 5, 4, 3, 2, 1][beat] ?? 0) * size;
  } else if (gesture === 2) {
    pose.down += ([0, 1, 2, 2, 1][beat] ?? 0) * size;
    pose.lean += Number(beat > 0 && beat < 5) * faces * size;
  } else if (gesture === 3) {
    pose.down += ([0, -1, -2, -2, -1, 1][beat] ?? 0) * size;
  } else if (gesture === 4) {
    pose.lean += ([0, 1, 2, 2, 2, 2, 2, 1, 1][beat] ?? 0) * faces * size;
  }
  pose.head = pose.down;
  return { pose, shine };
}
