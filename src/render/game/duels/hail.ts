// Slide open the two shutters, jam halfway if the fans seize.
export const hail = (wind: number, recoil: number) => [21 * wind + 8 * recoil, 5 * recoil] as const;

import type { PixelSprite } from '../../../art/pixel/types';
import type { BossState } from '../../../contracts';
import { grid, piece, snap, stamp } from '../pixels';
import type { Rig } from '../rig';

/** A fixed face, brass sliding rails and two fan pods. The original ice drill
 * becomes a bank of hanging teeth when the second compressor starts. */
export function cabinet(r: Rig, s: PixelSprite, b: BossState, gap: number, top: number, tint: number) {
  const { unit } = grid, x = snap(r.x), { bodies, under } = r.layers;
  const [bx,by] = s.box, deep = b.second;
  const block = (u: number,v: number,w: number,h: number,c: number) =>
    bodies.sprite(r.atlas.solid,x+u*unit,top+v*unit,w*unit/8,h*unit/8,0,c,1);
  const part = (u: number,v: number,w: number,h: number,left: number,y: number) =>
    stamp(bodies,piece(s.sheet,bx!+u,by!+v,w,h),x+left*unit,top+y*unit,tint);
  const glow = deep ? 0x3871ff : 0x4eccff;
  under.sprite(r.atlas.glow,x,r.y,6,5,0,glow,deep ? .72 : .41);
  for (const side of [-1,1]) {
    // Give the signal lamps a stem when the shutters are extended.
    block(side*(36+gap),28,5,30,0x291729);
    block(side*(36+gap),28,2,28,0xffcb86);
    for (const y of [44,72]) {
      block(side*47,y,50,10,0x26182e);
      block(side*47,y-1,50,5,0x97604d);
      block(side*47,y-2,50,2,0xffda92);
    }
    // The broad wing roots remain visible against both bright and dark skies.
    for (let j=0;j<(deep ? 4 : 2);j++) {
      const u = side*(53+17*j+gap), y = 80 - 9*j + (deep ? 12 : 0);
      part(85,115,30,69,u-15,y);
      block(u,y+1,22,8,0x251527);
      block(u,y,18,4,0xf7b96a);
    }
    part(side < 0 ? 0 : 133,0,67,115,side < 0 ? -100-gap : 33+gap,0);
  }
  part(67,0,66,184,-33,0);
  // Stepped facets, on the same pixel grid as the original cabinet.
  for (let k=-2;k<=2;k++) {
    const height = (deep ? 8 : 0) + [26,16,33][2-Math.abs(k)]!;
    for (let n=0;n<height;n+=4) {
      const w = Math.ceil(6*(height-n)/height), u = k*13+Math.sign(k)*Math.floor(n/4);
      block(u,11-n,w*2+2,5,0x241d3b);
      block(u,11-n,w*2,4,deep ? 0x499dff : 0x88c4e9);
      block(u-w*.5,11-n,w,4,0xedffff);
    }
  }
  block(0,13,66,7,0x341d31);
  block(0,12,62,3,0xffc269);
  block(0,12,12,12,0x643a44);
  block(0,12,8,8,glow);
  block(0,11,4,4,0xe7fcff);
}
