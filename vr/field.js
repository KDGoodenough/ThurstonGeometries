import {cross,dot,scale} from '../core/vector.js';
import {frame} from '../core/orientation.js';
import {axes,inner} from '../geometry/h2r/model.js';
import {productView} from '../geometry/product/view.js';
import {logFrom} from '../geometry/nil/model.js';
import {logAt} from '../geometry/sl2/model.js';
import {relative,lookup,farLookup} from '../geometry/sol/geodesic.js';
import {drawField,depthFor} from './scene.js';
import {style,layout} from './gl.js';

function basis(pose) {
  if(pose.frame) return pose.frame;
  const {right,up,forward}=frame(pose);
  return [right,up,forward];
}
function horizontal(pose) {
  const {right,position:p}=pose;
  return right ? [right,cross(p,right),p] : [...axes(pose),p];
}
function fromView([a,b,c]) {
  return ([x,y,z])=>[a[0]*x+b[0]*y+c[0]*z,a[1]*x+b[1]*y+c[1]*z,a[2]*x+b[2]*y+c[2]*z];
}

export const isLie=active=>active==='nil' || active==='sl2' || active==='sol';

// In the three Lie geometries, account for the change in *direction*
// under an eye displacement. Compute the derivative of the inverse
// geodesic map once per sample in the worker. Use invariant frame
// components so a head or stick rotation is always applied exactly.
function differential(model,pose,active,world) {
  const h=.003;
  const offsets=['right','lift','forward'].map(key=>model.move(pose,{[key]:h}).position);
  const sol=(p,q)=>{
    const w=relative(p,q),v=lookup(w,true) ?? farLookup(w);
    return v && scale(v,model.R);
  };
  const log=active==='nil'?logFrom:active==='sl2'?logAt:sol;
  const axes=basis(pose);
  return v=>{
    const distance=Math.hypot(...v);
    const p=model.pointAt(pose,scale(v,1/(distance || 1)),distance);
    const origin=log(pose.position,p);
    const data=[...world(v),1];
    for(let i=0;i<3;i++) {
      const q=origin && log(offsets[i],p);
      const change=q && q.map((x,j)=>(x-origin[j])/h);
      // Never extrapolate a large jump if two shortest rays exchange
      // places at a cut locus. Use the local flat limit for that sample.
      data.push(...(change && Math.hypot(...change)<24 ? change : scale(axes[i],-1)));
    }
    return data;
  };
}

// A snapshot stores 3D geometry around its center, never a pair of
// screenshots. For products keep the line height separate. For H³ use
// coordinates relative to the center to avoid cancellation on long trips.
export function encodePoint(active,model,pose) {
  const R=model.R;
  if(active==='hyperbolic') return v=>{
    const a=Math.hypot(...v)/R;
    return [...scale(v,a ? Math.sinh(a)/(R*a) : 1/R),Math.cosh(a)];
  };
  if(active==='product' || active==='h2r') {
    const {world}=productView(pose);
    const sphere=active==='product';
    return v=>{
      const [x,y,z]=world(v),a=Math.hypot(x,y)/R;
      const k=a ? (sphere ? Math.sin(a) : Math.sinh(a))/(R*a) : 1/R;
      return [k*x,k*y,sphere?Math.cos(a):Math.cosh(a),z];
    };
  }
  const world=fromView(basis(pose));
  return isLie(active) ? differential(model,pose,active,world) : v=>[...world(v),1];
}

function stream(fields) {
  const stride=fields.reduce((x,y)=>x+y);
  let length=0,data=new Float32Array(stride*1024);
  return {
    add(a,b,tint,alpha,width) {
      if(length===data.length) {
        const more=new Float32Array(length*2);
        more.set(data);
        data=more;
      }
      let i=length;
      for(let j=0;j<4;j++) data[i++]=a[j];
      if(b) for(let j=0;j<4;j++) data[i++]=b[j];
      style(data,i,tint,alpha,width);
      i+=5;
      for(let j=4;j<a.length;j++) data[i++]=a[j];
      if(b) for(let j=4;j<b.length;j++) data[i++]=b[j];
      length+=stride;
    },
    finish:()=>data.subarray(0,length)
  };
}

// A guard band keeps the next rows ready while turning. Transfer the
// interleaved arrays directly to the renderer, shared by both eyes.
export function buildField(state,pose,lens) {
  const {active,entry}=state;
  const encode=encodePoint(active,entry.model,pose),lie=isLie(active);
  const lines=stream(layout(lie,true)),dots=stream(layout(lie,false));
  const sx=lens.cx/lens.f,sy=lens.cy/lens.f;
  const outside=([x,y,z])=>(z<=0?1:0)|(x>sx*z?2:0)|(x< -sx*z?4:0)|(y>sy*z?8:0)|(y< -sy*z?16:0);
  let last,previous;
  function vertex(v) {
    if(last && last[0]===v[0] && last[1]===v[1] && last[2]===v[2]) return previous;
    last=v;
    return previous=encode(v);
  }
  drawField({
    line(a,b,tint,alpha,width) {
      if(outside(a)&outside(b)) return;
      lines.add(vertex(a),vertex(b),tint,alpha,width);
    },
    dot(p,tint,alpha,size) {
      if(!outside(p)) dots.add(vertex(p),null,tint,alpha,size);
    }
  },state,pose,1,depthFor(state),lens,'copies');
  return {lie,lines:lines.finish(),dots:dots.finish()};
}

// Convert rows to the column-major order required by GLSL.
function matrix(rows) {
  return new Float32Array(rows[0].flatMap((_,i)=>rows.map(r=>r[i])));
}
const identity=[[1,0,0],[0,1,0],[0,0,1]];
export function fieldView(active,model,origin,eye,units) {
  let rotation=identity,change=identity,offset=[0,0,0],kind=0;
  if(active==='hyperbolic') {
    kind=1;
    const source=[...origin.frame,origin.position];
    change=eye.frame.map(v=>source.map(e=>model.inner(e,v)));
  } else if(active==='product' || active==='h2r') {
    kind=active==='product'?2:3;
    const ip=kind===2?dot:inner,source=horizontal(origin);
    change=horizontal(eye).map(v=>source.map(e=>ip(e,v)));
    offset[2]=origin.position[3]-eye.position[3];
    rotation=identity.map(productView(eye).world);
  } else {
    rotation=basis(eye);
    if(active==='euclidean') {
      offset=origin.position.map((p,i)=>p-eye.position[i]);
    } else {
      kind=4;
      const image=model.images(origin,eye.position)[0];
      if(image) offset=scale(image.direction,image.distance);
    }
  }
  return {kind,offset,rotation:matrix(rotation),units,radius:model.R ?? 1,
    change:matrix(change.map(row=>[row[0],row[1],row[2],row[3] ?? 0]))};
}
