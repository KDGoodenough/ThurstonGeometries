import {subdivisionLines} from '../volume/spherical-grid.js';
import {drawInterior} from './grid.js';
import {add,sub,norm,unit,scale,clamp} from '../../core/vector.js';
import {paintCompass} from '../../render/compass.js';
import {palette} from '../../render/palette.js';
import {finishBackground} from '../../render/film.js';
import {wireframe,paintSpace} from '../../render/wire.js';
import {clipSegment} from '../../render/clip.js';
import {spherical} from '../curved/model.js';
import {tiling} from '../curved/tiling.js';
import {nextLevel,sphericalExit} from '../volume/boundaries.js';
import {product,R,SIDE,chart,localFrame,horizontalLog} from './model.js';

const tint='#ffca84';
const mesh=tiling(spherical);
const base=([x,y,,w])=>unit([x,y,w]);
function sample(a,b,n) {
  return Array.from({length:n+1},(_,i)=>unit(add(scale(a,n-i),scale(b,i))));
}
const corners=mesh.vertices.map(base);
const mids=mesh.edges.map(({mid})=>base(mid));
const arcs=mesh.edges.map(({a,b})=>sample(base(a),base(b),32));
const lines=mesh.faces.flatMap(f=>f.details.map(([a,b])=>sample(base(a),base(b),14)));
const sparse=subdivisionLines(4,3).map(({a,b})=>sample(a,b,12));

// A geodesic in the product has two constant speeds. A horizontal arc
// generally projects to a curve, so sample before taking the spherical
// logarithm and break at the cut locus (the opposite point on the sphere).
function draw(pose,wire,details,volume,depth=1) {
  const {local}=localFrame(pose),z=pose.position[3];
  if(volume && depth>2) drawInterior(pose,wire,depth);
  const detailWeight=volume ? .3-.22*clamp((depth-2)/.75,0,1) : .3;
  const log=p=>horizontalLog(pose.position,p);
  const logs=arcs.map(arc=>arc.map(log));
  const minor=details ? (volume?sparse:lines).map(arc=>arc.map(log)) : [];
  const posts=corners.map(log),fine=mids.map(log);
  const fade=(h,dz)=>volume ? Math.max(0,1-(Math.hypot(norm(h),dz)/(3.25*SIDE*depth))**1.6)**1.6
    : clamp((Math.PI*R-norm(h))/7,0,1)*clamp(Math.abs(z)*40,0,1);
  function layer(segments,dz,detail) {
    for(const arc of segments) {
      let last=null;
      for(const h of arc) {
        if(last && h && norm(sub(h,last))<R) {
          const alpha=fade(scale(add(h,last),.5),dz);
          wire.edge(local(last,dz),local(h,dz),alpha*(detail ? detailWeight : .94),detail,false);
        }
        last=h;
      }
    }
  }
  const center=volume ? Math.round(z/SIDE) : 0;
  const range=volume ? Math.floor(3.25*depth+1) : 0;
  for(let k=center-range;k<=center+range;k++) {
    const dz=k*SIDE-z;
    layer(logs,dz,false);
    if(details && (!volume || Math.abs(dz)<1.9*SIDE)) {
      layer(minor,dz,true);
      if(volume) layer(logs,dz+SIDE/2,true);
    }
    for(const h of posts) if(h) wire.node(local(h,dz),fade(h,dz));
    if(!volume) continue;
    for(const group of details ? [posts,fine] : [posts]) for(const h of group) {
      if(!h) continue;
      const detail=group===fine;
      const alpha=fade(h,dz+SIDE/2)*(detail ? detailWeight : .94);
      wire.edge(local(h,dz),local(h,dz+SIDE),alpha,detail,false);
    }
  }
}

export const productCells={
  tint,name:'Spherical prisms',count:3,alternateCount:4,plural:'prisms',short:'3 or 4 prisms per edge',
  description:'Six spherical squares cover each layer. Join matching corners on successive layers to form equal prisms. Three meet at each vertical edge and four at each horizontal edge. Higher depth subdivides nearby prisms along the sphere and in height. Repeat and On face use the original prisms. Press C, then X to compare.',
  edge(horizontal=false) {
    return horizontal ? chart([-Math.PI*R/4,0,0]) : product.corner(SIDE/2);
  },
  hit(pose,ray) {
    const {horizontal,vertical}=localFrame(pose).world(ray);
    const speed=norm(horizontal);
    const t=nextLevel(pose.position[3],vertical,SIDE);
    const f=speed<1e-10 ? Infinity : R*sphericalExit(pose.position.slice(0,3),unit(horizontal))/speed;
    return product.pointAt(pose,ray,Math.min(t,f));
  },
  draw(pose,wire,details,depth=1) { draw(pose,wire,details,true,depth); }
};
export const productEnvironment={
  fitWidth:true,overlay:finishBackground,
  compass(ctx,pose) {paintCompass(ctx,product.chartAxes(pose));},
  background(ctx,pose,lens,settings) {
    const horizon=lens.cy+Math.tan(pose.pitch)*lens.f;
    paintSpace(ctx,lens,tint,clamp(horizon,-lens.height,2*lens.height));
    if(!settings.grid) return;
    const wire=wireframe(ctx,lens,tint);
    draw(pose,wire,settings.details,false);
    wire.paint();
  },
  guides(ctx,pose,lens,points,ghost) {
    const {local}=localFrame(pose);
    ctx.save();
    ctx.lineWidth=1.35;
    ctx.setLineDash([3.5,4.5]);
    for(const item of ghost ? [...points,ghost] : points) {
      const h=horizontalLog(pose.position,item.position);
      if(!h || !item.position[3]) continue;
      const z=pose.position[3];
      const line=clipSegment(lens,local(h,item.position[3]-z),local(h,-z));
      if(!line) continue;
      const [a,b]=line.map(v=>lens.project(v));
      ctx.strokeStyle=palette[item.color].base;
      ctx.globalAlpha=item===ghost ? .45 : .8;
      ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
    }
    ctx.restore();
  }
};
