import { POSES, type Pose } from '../../art/pixel/pose';
import type { PixelSprite } from '../../art/pixel/types';

// Each round starts at a different point in the gesture list.
const starts = [7, 15, 24, 30, 39];
const jump = [0, 0, 5, 9, 11, 11, 8, 4, 0, 0];
const bow = [2, 3, 0, -1, -1, -1, 0, 0, 4, 3, 1, 0, -1, -2, -2, -2, -2, -1, -1, 0];
const glint = [0, 1, 2, 3, 2, 1];
const wind = [0, 0, 1, 2, 3, 4, 5, 5, 4, 3, 2, 1];
const nod = [0, 1, 2, 2, 1, 0, -1, -1, 0];
const lift = [0, 1, 1, 0, -1, -2, -2, -2, -2, -1, -1, 0];
const glance = [0, 1, 2, 2, 2, 2, 2, 1, 1, 0];

export function idle(look: PixelSprite, size: number, time: number, tap: number) {
  const faces = look.faces ?? -1;
  const breath = Math.cos(time * 1.86), weight = Math.sin(time * .83);
  const pose: Pose = {
    down: Math.round(size * (1 - breath)), head: 0, lean: Math.round(1.5 * size * Math.sin(time * .83 + .34)),
    hip: Math.round(size * weight), hop: 0, landed: 9, gust: 0,
  };
  let shine = 0;
  const elapsed = tap < 0 ? time : time - tap, round = Math.floor(elapsed / 40), t = elapsed % 40;
  const slot = starts.findIndex(start => t >= start && t < start + 1);
  const gesture = slot < 0 ? -1 : (slot + 2 * round) % starts.length;
  const beat = Math.floor(POSES * (t - (starts[slot] ?? 0)) + 1e-6);
  const i = Math.floor(POSES * elapsed + 1e-6);
  if (tap >= 0 && i >= 0 && i < bow.length) {
    pose.hop = (jump[i] ?? 0) * size;
    pose.down = bow[i]! * size;
    pose.lean = faces * size * (i < 2 ? 1 : i < 8 ? -1 : i < 11 ? 1 : i < 18 ? -2 : -1);
    pose.hip = i >= 12 ? faces * size : 0;
    if (i >= 8) pose.landed = (i - 8) / POSES;
    pose.gust = (wind[i - 1] ?? 0) * size;
    if (look.lens) shine = glint[i - 11] ?? 0;
  } else if (gesture === 0 && look.lens) {
    shine = glint[beat] ?? 0;
    pose.lean += Number(beat > 0 && beat < 6) * faces * size;
  } else if (gesture === 1) {
    pose.gust = (wind[beat] ?? 0) * size;
    pose.lean -= Number(beat > 2 && beat < 9) * faces * size;
  } else if (gesture === 2) {
    pose.down += (nod[beat] ?? 0) * size;
    pose.lean += Number(beat > 0 && beat < 5) * faces * size;
  } else if (gesture === 3) {
    pose.down += (lift[beat] ?? 0) * size;
    pose.lean -= Number(beat >= 4 && beat <= 9) * faces * size;
  } else if (gesture === 4) {
    pose.lean += (glance[beat] ?? 0) * faces * size;
    pose.hip += Number(beat >= 3 && beat <= 7) * faces * size;
  }
  pose.head = pose.down;
  return { pose, shine };
}
