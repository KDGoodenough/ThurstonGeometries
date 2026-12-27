import { clamp, norm } from '../../core/vector.js';
import { palette } from '../../render/palette.js';
import { paintCompass } from '../../render/compass.js';
import { clipSegment } from '../../render/clip.js';
import { finishBackground } from '../../render/film.js';
import { paintAtmosphere } from './atmosphere.js';
import { tiling, fold } from './tiling.js';

// On a quadric, a geodesic segment projects to a straight segment in the
// pinhole image. Clipping the ambient linear interpolation is exact because
// its final normalization would cancel in the perspective divide.
function line(ctx,lens,v,w) {
  const clipped=clipSegment(lens,v,w,.0001);
  if(!clipped) return false;
  const [a,b]=clipped.map(p=>lens.project(p));
  ctx.moveTo(a.x,a.y);
  ctx.lineTo(b.x,b.y);
  return true;
}
function drawGrid(ctx,observer,lens,model,details) {
  const sphere=model.k===1;
  const opacity=clamp(Math.abs(observer.position[2])*40,0,1);
  if(!opacity) return;
  const pose=sphere ? observer : fold(observer);
  const local=p=>model.camera(pose,p);
  const {edges,vertices,faces}=tiling(model);
  const foot=model.foot(pose.position);
  const distance=p=>sphere ? 0 : -model.inner(foot,p);
  const tint=sphere?'#c5adff':'#83f3ff';
  ctx.save();
  ctx.lineCap='round';
  ctx.strokeStyle=tint;
  if(details) {
    ctx.lineWidth=.85;
    for(const face of faces) {
      const d=distance(face.center);
      if(d>10) continue;
      ctx.globalAlpha=opacity*(sphere ? .24 : .24*clamp((10-d)/8,0,1));
      ctx.beginPath();
      for(const [a,b] of face.details) line(ctx,lens,local(a),local(b));
      ctx.stroke();
    }
  }
  ctx.lineWidth=1.6;
  for(const {a,b,mid} of edges) {
    const d=distance(mid);
    if(d>55) continue;
    const alpha=opacity*(sphere ? .65 : .69*clamp((55-d)/45,0,1)/Math.sqrt(1+.045*d));
    ctx.beginPath();
    if(line(ctx,lens,local(a),local(b))) {
      ctx.globalAlpha=alpha;
      ctx.stroke();
    }
  }
  for(const vertex of vertices) {
    const d=distance(vertex);
    if(d>18) continue;
    const v=local(vertex);
    if(v[2]<=.001) continue;
    const q=lens.project(v);
    if(!q || !lens.contains(q,10)) continue;
    const r=clamp(4.5/Math.max(1,norm(v)),1,4.5);
    ctx.globalAlpha=opacity*clamp((18-d)/13,0,1);
    ctx.fillStyle=tint;
    ctx.beginPath();
    ctx.arc(q.x,q.y,r,0,Math.PI*2);
    ctx.fill();
    ctx.fillStyle='#f6fbff';
    ctx.beginPath();
    ctx.arc(q.x,q.y,r*.53,0,Math.PI*2);
    ctx.fill();
  }
  ctx.restore();
}

function guide(ctx,pose,lens,model,marker,ghost) {
  const {position,color}=marker;
  const foot=model.foot(position);
  if(!foot || model.samePoint(position,foot)) return;
  const v=model.camera(pose,position), w=model.camera(pose,foot);
  if (norm(v)<1e-8 || norm(w)<1e-8) return;
  const base=palette[color].base;
  ctx.save();
  for(const sign of model.k===1 ? [1,-1] : [1]) {
    const a=v.map(x=>sign*x),b=w.map(x=>sign*x);
    if(a[2]<0 && b[2]<0) continue;
    ctx.strokeStyle=base;
    ctx.globalAlpha=ghost ? .45 : sign===1 ? .85 : .55;
    ctx.lineWidth=1.35;
    ctx.setLineDash(sign>0?[3.5,4.5]:[2,5]);
    ctx.beginPath();
    if(line(ctx,lens,a,b)) ctx.stroke();
    ctx.setLineDash([]);
    const p=lens.project(b);
    if(!p || !lens.contains(p,40)) continue;
    const r=clamp(.014*lens.f/norm(w),4,22);
    const angle=Math.atan2(a[0]*b[2]-b[0]*a[2],a[1]*b[2]-b[1]*a[2]);
    const tilt=clamp(Math.abs(pose.position[2])/norm(w),.21,1);
    ctx.save();
    ctx.translate(p.x,p.y);
    ctx.rotate(angle);
    ctx.scale(1,tilt);
    const halo=ctx.createRadialGradient(0,0,0,0,0,5*r);
    halo.addColorStop(0,base+'72');
    halo.addColorStop(1,base+'00');
    ctx.fillStyle=halo;
    ctx.fillRect(-5*r,-5*r,10*r,10*r);
    ctx.beginPath();
    ctx.arc(0,0,r,0,Math.PI*2);
    ctx.stroke();
    ctx.fillStyle=base+'66';
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

export function curvedEnvironment(model) {
  return {
    fitWidth:true,
    overlay:finishBackground,
    compass(ctx,pose) { paintCompass(ctx,model.chartAxes(pose)); },
    background(ctx,pose,lens,settings) {
      paintAtmosphere(ctx,pose,lens,model);
      if(settings.grid) drawGrid(ctx,pose,lens,model,settings.details);
    },
    guides(ctx,pose,lens,points,ghost) {
      for(const point of points) guide(ctx,pose,lens,model,point,false);
      if(ghost) guide(ctx,pose,lens,model,ghost,true);
    }
  };
}
