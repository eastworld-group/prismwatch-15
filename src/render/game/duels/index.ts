import type { PixelSprite } from '../../../art/pixel/types';
import type { BossState } from '../../../contracts';
import { JAW } from '../../../data/duel';
import { arc } from '../paint';
import { grid, piece, snap, stamp } from '../pixels';
import type { Rig } from '../rig';
import { cabinet, hail } from './hail';
import { kiln } from './kiln';
import { spindle } from './spindle';
import { split } from './split';

const motion = { 'spindle-nest': spindle, kilnback: kiln, splitjaw: split, 'hail-cabinet': hail };
const tau = Math.PI * 2, ink = 0x20132a;

export function duelBody(r: Rig, s: PixelSprite, b: BossState, calm: boolean) {
  const d = b.duel!, elapsed = JAW.open - b.stunned;
  const recoil = Math.min(1, elapsed / 28, b.stunned / 68);
  const wind = b.attack ? Math.min(1, b.attack.tick / JAW.hold) : Math.max(d.dive / JAW.dive, 1 - elapsed / 28);
  const [spread, rear] = motion[b.boss as keyof typeof motion](wind, recoil);
  const { unit } = grid, { bodies } = r.layers;
  const [x,y,w,h] = s.box as [number, number, number, number];
  const gap = Math.round(spread * (calm ? .5 : 1)), left = snap(r.x) - s.pivot[0]! * unit;
  const top = snap(r.y) + (Math.round(rear * (calm ? .4 : 1)) - s.pivot[1]!) * unit;
  const tint = b.stunned && b.boss === 'hail-cabinet' ? 0x89ddff : r.shade;
  if (b.boss === 'hail-cabinet') return cabinet(r,s,b,gap,top,tint);
  if (!gap) return stamp(bodies, piece(s.sheet,x,y,w,h),left,top,tint);
  const half = Math.floor(w / 2);
  if (gap > 0) {
    bodies.sprite(r.atlas.solid,r.x,r.y, (gap + 3) * unit / 4, h * unit / 14,0,ink,1);
    for (let i = -2; i <= 2; i++)
      bodies.sprite(r.atlas.solid,r.x,r.y + i * 16 * unit,gap * unit / 4,.6 * unit,0,0x856164,1);
  }
  stamp(bodies,piece(s.sheet,x,y,half,h),left - gap * unit,top,tint);
  stamp(bodies,piece(s.sheet,x+half,y,w-half,h),left + (half+gap)*unit,top,tint);
}

export function signal(r: Rig, b: BossState) {
  const { warn } = r.layers, { solid, glow } = r.atlas, a = b.attack, d = b.duel!;
  const cold = b.boss === 'hail-cabinet', colour = cold ? 0x6edaff : 0xff8723;
  const line = (x: number,y: number,u: number,v: number,w: number,c: number,alpha = 1) =>
    warn.line(solid,x,y,u,v,w,w,c,alpha,alpha);
  if (!a) {
    const travel = d.dive ? 1 - d.dive / JAW.dive : d.rest && !b.stunned ? 1 : 0;
    if (!travel || b.boss === 'spindle-nest') return;
    const alpha = d.dive ? .85 : Math.max(0,1 - (JAW.rest - d.rest) / 45);
    if (!alpha) return;
    for (let j = -2; j <= 2; j++) {
      const x = r.x + j * 12, y = r.y + 45, end = x + j * (cold ? 62 : 14);
      line(x,y,end,y + (860-y)*travel, cold ? 6 : 19, j ? colour : 0xfffed8,alpha);
    }
    return;
  }
  const t = a.tick / a.warnTicks, egg = a.id === 'swarm';
  for (const m of a.marks) {
    // Keep the glowing rotor centred on the metal fan even when the
    // phone rounds the pixel scale. The touch radius covers this movement.
    const fan = cold && m !== a.marks[2];
    const reach = (67 + 21*Math.min(1,a.tick/JAW.hold)) * grid.unit;
    const x = fan ? m.x + Math.sign(m.x-r.x)*Math.max(-17,Math.min(17,reach-96)) : m.x;
    const y = fan ? r.y-36*grid.unit : m.y;
    const filled = m.lit / m.need;
    const rim = t >= JAW.tapFrom && !d.tapped ? 0x76fff3 : 0xffce62;
    const radius = cold ? 27 : egg ? 14 + 12*t : 24;
    const ring = (lo: number,hi: number,c: number,angle = tau) =>
      arc(warn,solid,x,y,lo,hi,-tau/4,angle-tau/4,28,c,1);
    if (a.id === 'transfer') {
      line(x-73,y,x+73,y,18,ink);
      line(x-70,y,x+70,y,8,colour);
      for (const side of [-1,1]) line(x+side*68,y,x+side*(68-55*t),y,4,0xfffddd);
    }
    if (filled >= 1) { ring(14,17,0x74ffe6); continue; }
    warn.sprite(glow,x,y,1+2*t,1+2*t,0,colour,.35+.5*t);
    ring(0,radius+3,ink);
    ring(0,radius,rim);
    ring(0,radius-3,cold ? 0x18587f : egg ? 0xd68033 : 0xb53418);
    if (fan) {
      for (let i = 0; i < 5; i++) {
        const angle = tau * (i/5 + t*t*1.5);
        warn.sprite(solid,x+Math.cos(angle)*11,y+Math.sin(angle)*11,1.9,.78,angle+.4,0xcffaff,1);
      }
     } else if (cold) {
      ring(0,16,0x41bfff);
      ring(0,9,0xffffff);
    } else if (egg) {
      ring(0,radius-6,0xffdf94);
      line(x-5,y-radius+3,x+4,y,3,ink);
      line(x+4,y,x-5,y+filled*radius,3,ink);
    } else {
      ring(0,8+11*t,0xffeda4);
      if (a.id === 'flame') for (let i=-1;i<=1;i++) line(x-14,y+i*9,x+14,y+i*9,4,ink);
    }
    if (filled) ring(radius+4,radius+7,0x80ffe0,filled*tau);
  }
}
