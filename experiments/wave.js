import {locate} from '../core/atlas.js';
import {trailRenderer} from './trails.js';
import {emitter} from './emitters.js';
import {radiusFor} from '../geometry/depth.js';

// Midpoints of equal-area latitude strips, offset by the golden angle.
// Traverse the strips in bit-reversed order so drawing a short prefix
// for a distant copy still samples the whole sphere, without flicker.
export function directions(count) {
  const result=[],angle=Math.PI*(3-Math.sqrt(5));
  const size=2**Math.ceil(Math.log2(count));
  for(let n=0;n<size;n++) {
    let i=0;
    for(let b=1;b<size;b*=2) i=2*i+Number((n&b)!==0);
    if(i>=count) continue;
    const z=1-(2*i+1)/count,h=Math.sqrt(1-z*z);
    result.push([h*Math.cos(i*angle),h*Math.sin(i*angle),z]);
  }
  return result;
}

function paint(ctx,points,color,opacity,size,primary) {
  if(!points.length) return;
  // Batched circular paths merge coincident rays at a focus.
  ctx.beginPath();
  for(let i=0;i<points.length;i+=2) {
    ctx.moveTo(points[i]+size,points[i+1]);
    ctx.arc(points[i],points[i+1],size,0,Math.PI*2);
  }
  ctx.strokeStyle=color;
  ctx.lineWidth=primary ? 5 : 2;
  ctx.globalAlpha=opacity*.20;
  ctx.stroke();
  ctx.fillStyle=color;
  ctx.globalAlpha=opacity;
  ctx.fill();
  if(primary) {
    ctx.strokeStyle='#ffffff';
    ctx.globalAlpha=.78;
    ctx.lineWidth=.8;
    ctx.stroke();
  }
}

export function wave({model,repeat:rule},source,count,address) {
  if(!Number.isInteger(count) || count<1) throw new RangeError('Choose a positive particle count.');
  const point={position:source,address};
  const space=emitter(model,source,rule),initial=space.at(source);
  let local=source,origin=initial;
  const vectors=directions(count);
  const maxRadius=model.k===1 ? 2*Math.PI*model.R : Math.min(64,(model.range ?? Infinity)-3);
  let previousEye,previousDepth,centers,previousRadius,rays;

  // Originals always get every ray. The additional particle budget is
  // shared across nearby copies, favoring sources nearer the observer.
  const budget=model.k===1 ? Math.min(9000,(rule.n-1)*count) :
    ({'sol-v1':3200,'nil-v1':4800,'sl2-cover-v1':4200})[model.id] ?? 13000;
  const transforms=new WeakMap();
  function copies(pose,depth) {
    if(pose.position===previousEye && depth===previousDepth) return centers;
    const reach=radiusFor(rule,depth);
    const nearby=rule.prepare(pose.position,depth)(source);
    centers=[];
    let weight=0;
    for(const p of nearby) {
      if(local && rule.isSource(local,p)) continue;
      const distance=model.k===1
        ? model.R*Math.acos(Math.max(-1,Math.min(1,model.inner(pose.position,p))))
        : model.images(pose,p)[0]?.distance ?? (model.samePoint(pose.position,p) ? 0 : reach);
      const f=Number.isFinite(reach) ? distance/reach : model.k===1 ? distance/(1.2*Math.PI*model.R) : 0;
      if(f>=.98) continue;
      const w=(1-f)**2;
      weight+=w;
      centers.push({p,w,f});
    }
    // Give the nearest emitters priority. Distributing the budget over
    // thousands of remote cells would round most of them to zero rays.
    if((depth>2 || rule.n) && centers.length>640) {
      centers.sort((a,b)=>a.f-b.f);
      centers.length=640;
      weight=centers.reduce((sum,c)=>sum+c.w,0);
    }
    for(const c of centers) {
      c.n=Math.min(count,Math.round(c.w*budget/weight));
      if(!c.n) continue;
      if(model.k===1) {
        if(!transforms.has(c.p)) transforms.set(c.p,space.at(c.p));
        c.emit=transforms.get(c.p);
      } else c.emit=space.at(c.p);
    }
    previousEye=pose.position;
    previousDepth=depth;
    return centers;
  }

  function particles(radius) {
    if(previousRadius!==radius) {
      rays=vectors.map(d=>space.ray(d,radius));
      previousRadius=radius;
    }
    return rays;
  }
  let trails=null;
  function draw(ctx,lens,pose,radius,repeat=false,depth=1,color='#45f1cc',trailLength=0) {
    // A chart change moves the primary emitter in local coordinates.
    // Keep using the saved seed for the orbit, even with no local primary.
    const center=locate(model,point,pose.address);
    if(local!==center) {
      local=center;
      origin=local && space.at(local);
      previousEye=trails=null;
    }
    const echoes=repeat ? copies(pose,depth) : null;
    const heads=trailLength>0 && radius>0 ? [] : null;
    if(!heads) trails=null;
    const project=space.projector(pose),values=particles(radius);
    const layers=[[],[],[],[],[]];
    function trace(emit,n,layer) {
      const dots=layers[layer];
      for(let i=0;i<n;i++) {
        const v=project(emit(values[i]));
        if(heads) heads.push(v);
        if(!v) continue;
        // The spherical long ray is the reverse of the short one. With
        // antipodal repeats its image coincides with the opposite wave.
        if(model.k===1 && (!repeat || !rule.shortOnly) && v[2]<0) {
          const p=lens.project([-v[0],-v[1],-v[2]]);
          if(p && lens.contains(p,4)) layers[2].push(p.x,p.y);
        }
        const pixel=lens.project(v);
        if(pixel && lens.contains(pixel,4)) dots.push(pixel.x,pixel.y);
      }
    }
    if(origin) trace(origin,count,4);
    if(echoes) for(const c of echoes) {
      if(c.n) trace(c.emit,c.n,Math.min(3,Math.floor(4*(1-c.f))));
    }
    ctx.save();
    if(heads?.length) {
      trails??=trailRenderer(space,vectors,origin,model,rule.shortOnly);
      trails(ctx,lens,pose,echoes,radius,trailLength,heads,project,color);
    }
    for(let i=0;i<4;i++) paint(ctx,layers[i],color,.12+i*.105,1+i*.16,false);
    paint(ctx,layers[4],color,.98,count>1000 ? 1.65 : count>360 ? 2 : 2.45,true);
    ctx.restore();
  }
  return {maxRadius,draw,projector:space.projector,sample(radius,p=source,limit=count) {
    const map=p===source ? initial : space.at(p);
    const values=particles(radius);
    return (limit<count ? values.slice(0,limit) : values).map(map);
  }};
}
