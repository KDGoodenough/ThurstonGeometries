import {lieDepth} from '../depth.js';
import {L,H,planar} from './frame.js';
import {twoRings} from '../patterns.js';
import {add,sub,dot,norm,unit,scale,clamp} from '../../core/vector.js';
import {R,range,absolute,relative,inverse,shoot,steps} from './geodesic.js';

const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const mix=(a,s,b,t)=>add(scale(a,s),scale(b,t));
const basis=[[1,0,0],[0,1,0],[0,0,1]];
export const local=(pose,v)=>pose.frame.map(e=>dot(e,v));
const world=({frame:[r,u,f]},[x,y,z])=>add(mix(r,x,u,y),scale(f,z));
const chartAxes=pose=>basis.map(e=>local(pose,e));
const pointValid=p=>Array.isArray(p) && p.length===3 &&
  p.every((v,i)=>Number.isFinite(v) && Math.abs(v)<=(i===2?112:1e6));
const samePoint=(a,b)=>norm(relative(a,b))<1e-9;

function turn({position,frame:[r,u,f]},yaw,pitch) {
  const x=mix(r,Math.cos(yaw),f,-Math.sin(yaw));
  const y=mix(f,Math.cos(yaw),r,Math.sin(yaw));
  return {position,frame:[x,mix(u,Math.cos(pitch),y,-Math.sin(pitch)),mix(y,Math.cos(pitch),u,Math.sin(pitch))]};
}
const home=()=>focus({position:[6,1,1.6],frame:[basis[0],basis[2],basis[1]]},center);
function pointAt(pose,ray,length) {
  const v=scale(world(pose,ray),length/R);
  return absolute(pose.position,shoot(...v,steps(v)));
}
function travel(pose,v) {
  const frame=pose.frame.map(e=>[...e]);
  const position=absolute(pose.position,shoot(...v,steps(v),frame));
  const r=unit(frame[0]),u=unit(sub(frame[1],scale(r,dot(frame[1],r))));
  return {position,frame:[r,u,cross(u,r)]};
}
function move(pose,{right=0,lift=0,forward=0}) {
  const v=scale(world(pose,[right,lift,forward]),1/R);
  if(norm(v)>20) return pose;
  const next=travel(pose,v);
  return pointValid(next.position) ? next : pose;
}
// Repetition already computes local log vectors to cull the orbit.
// Reuse those projections only at this exact eye. Saved points always
// get the high-accuracy solve, as do copies after moving the observer.
export const copyImages=new WeakMap();
function images(pose,p) {
  const cached=copyImages.get(p);
  const v=cached?.eye===pose.position ? cached.velocity : inverse(relative(pose.position,p),false,lieDepth/R);
  if(!v || norm(v)<1e-10) return [];
  return [{direction:unit(local(pose,v)),distance:R*norm(v)}];
}
function focus(pose,p) {
  let image=images(pose,p)[0];
  if(!image || image.distance<.05) {
    // At coincidence or beyond the local shooting window, move close
    // enough to see the saved point. A vertical offset is always safe.
    pose={...pose,position:[p[0],p[1],p[2]+(p[2]>0?-5:5)]};
    image=images(pose,p)[0];
  }
  const [x,y,z]=image.direction;
  return turn(pose,Math.atan2(x,z),Math.atan2(y,Math.hypot(x,z)));
}

// Interpolate the remaining camera rotation after parallel transport.
// For a half turn, use the longest column of I + rotation to find the axis.
function interpolate(a,b,t) {
  if(t<=0) return a;
  if(t>=1) return b;
  const delta=inverse(relative(a.position,b.position));
  if(!delta) return b;
  const mid=travel(a,scale(delta,t)),end=travel(a,delta);
  const columns=b.frame.map(e=>local(end,e));
  const [x,y,z]=columns;
  const cos=clamp((x[0]+y[1]+z[2]-1)/2,-1,1);
  const skew=[y[2]-z[1],z[0]-x[2],x[1]-y[0]];
  let axis=unit(skew);
  if(cos<-.99999) {
    const diag=[x[0],y[1],z[2]],k=diag.indexOf(Math.max(...diag));
    axis=unit(columns.map((v,i)=>(v[k]+columns[k][i])/2-(i===k?cos:0)));
    if(dot(axis,skew)<0) axis=scale(axis,-1);
  }
  const angle=t*Math.acos(cos),c=Math.cos(angle),s=Math.sin(angle);
  const frame=basis.map(e=>world(mid,add(mix(e,c,cross(axis,e),s),scale(axis,(1-c)*dot(axis,e)))));
  return {position:mid.position,frame};
}

// Center the pair on the same lattice column. The horizontal metric
// scales X and Y reciprocally, so each ring is square in its own layer.
// At ±H/4 one diagonal of each ring follows a lattice midline.
const center=[...planar(.5,1.5),0];
const examples=twoRings(4,(a,level)=>{
  const z=level*H/4,k=Math.exp(z/R),r=L/3;
  return [center[0]+r*k*Math.cos(a),center[1]+r*Math.sin(a)/k,z];
},Math.PI/4);

export const model={
  // range bounds the dense grid and wave particles. Saved points are
  // projected individually, so they can use the full sight distance.
  id:'sol-v1',name:'Sol',axes:['X','Y','Z'],exampleName:'Paired Sol squares',examples,R,range:R*range,
  home,turn,move,pointAt,images,focus,mix:interpolate,chartAxes,
  reverse:pose=>turn(pose,Math.PI,0),
  observerPoint:pose=>[...pose.position],pointValid,samePoint,
  coordinates:p=>[...p],fromCoordinates:p=>pointValid(p)?[...p]:null
};
