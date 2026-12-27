import {sub,clamp} from '../../core/vector.js';
import {palette} from '../../render/palette.js';

import {clipSegment} from '../../render/clip.js';
export {clipSegment};

/** Fade by eye-space depth. The reciprocal of depth is affine along a
 * projected line. Sampling in that coordinate avoids dark bands at grazing angles.
 */
function gridLine(ctx,lens,from,to,major,range) {
  const ends = clipSegment(lens,from,to);
  if (!ends) return;
  const [a,b]=ends, p=lens.project(a), q=lens.project(b);
  const fade = ctx.createLinearGradient(p.x,p.y,q.x,q.y);
  for (let i=0; i<=10; ++i) {
    const t=i*.1;
    const d=1/((1-t)/a[2]+t/b[2]);
    const fog=Math.exp(-((d/range)**1.55));
    const opacity=fog*(major ? .60 : .35);
    fade.addColorStop(t,'rgba(118,161,242,'+opacity+')');
  }
  ctx.beginPath();
  ctx.moveTo(p.x,p.y);
  ctx.lineTo(q.x,q.y);
  ctx.strokeStyle=fade;
  ctx.lineWidth=major ? 1.12 : .85;
  ctx.stroke();
}

export function paintGrid(ctx,pose,basis,lens,details=true) {
  const [x,y,z] = pose.position;
  if (Math.abs(z) < .001) return;
  // Increase the cell size at high altitude to bound line density.
  const step = 2 ** Math.max(0, Math.floor(Math.log2(Math.abs(z)/6)));
  const range = Math.max(18,Math.abs(z)*3.2);
  const n=Math.ceil(range*3.1/step);
  const wx=Math.round(x/step), wy=Math.round(y/step);
  const vertex=(i,j)=>basis.local([i*step-x,j*step-y,-z]);
  for(let k=-n;k<=n;k++) {
    if(details || (wx+k)%5===0) gridLine(ctx,lens,vertex(wx+k,wy-n),vertex(wx+k,wy+n),(wx+k)%5===0,range);
    if(details || (wy+k)%5===0) gridLine(ctx,lens,vertex(wx-n,wy+k),vertex(wx+n,wy+k),(wy+k)%5===0,range);
  }
  // Light, repeating points provide motion cues when looking straight down.
  ctx.fillStyle='#bad5ff';
  const count=Math.ceil(range*1.6/step);
  for(let i=-count;i<=count;i++) {
    for(let j=-count;j<=count;j++) {
      const major=(wx+i)%5===0 && (wy+j)%5===0;
      if(!details && !major) continue;
      const v=vertex(wx+i,wy+j);
      if(v[2]<.015) continue;
      const p=lens.project(v);
      if(!lens.contains(p)) continue;
      const t=clamp(1-v[2]/(range*1.55),0,1);
      const r=major ? .9+2.25*t : .4+.89*t;
      ctx.globalAlpha=.7*t;
      ctx.beginPath();
      ctx.arc(p.x,p.y,r,0,Math.PI*2);
      ctx.fill();
    }
  }
  ctx.globalAlpha=1;
}

export function paintGuide(ctx,pose,basis,lens,point,preview=false) {
  const {position,color}=point;
  const v=basis.local(sub(position,pose.position));
  const foot=basis.local(sub([position[0],position[1],0],pose.position));
  const p=lens.project(foot);
  const ends=clipSegment(lens,v,foot);
  ctx.save();
  const base=palette[color].base;
  if(ends && Math.abs(position[2])>.0001) {
    const [a,b]=ends.map(v=>lens.project(v));
    ctx.beginPath();
    ctx.strokeStyle=base;
    ctx.globalAlpha=preview ? .5 : .84;
    ctx.setLineDash([3.5,4.5]);
    ctx.moveTo(a.x,a.y);
    ctx.lineTo(b.x,b.y);
    ctx.lineWidth=1.3;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if(p && lens.contains(p,80)) {
    const radius=clamp(lens.f*.14/foot[2],4,27);
    const factor=clamp(Math.abs(pose.position[2])/Math.hypot(...foot),.23,1);
    ctx.translate(p.x,p.y);
    ctx.scale(1,factor);
    const light=ctx.createRadialGradient(0,0,0,0,0,radius*6);
    light.addColorStop(0,base+'50');
    light.addColorStop(.4,base+'24');
    light.addColorStop(1,base+'00');
    ctx.fillStyle=light;
    ctx.fillRect(-radius*6,-radius*6,radius*12,radius*12);
    ctx.beginPath();
    ctx.arc(0,0,radius,0,Math.PI*2);
    ctx.strokeStyle=base;
    ctx.lineWidth=1.7;
    ctx.stroke();
    ctx.fillStyle=base+'56';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0,0,radius*.32,0,Math.PI*2);
    ctx.fillStyle=base;
    ctx.fill();
  }
  ctx.restore();
}
