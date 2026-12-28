import {mixRoll} from '../../core/roll.js';
import {twoRings} from '../patterns.js';
import {clamp,norm,scale} from '../../core/vector.js';
import {frame} from '../euclidean/model.js';

// Heisenberg coordinates. Multiplication by [a,b,c] on the left sends
// [x,y,z] to [a+x,b+y,c+z+a*y/S]. It preserves the orthonormal coframe
// dx, dy, dz - x dy/S. The camera angles refer to its dual frame.
export const S=8;
const {sin,cos,PI}=Math;
const wrap=t=>t-2*PI*Math.floor((t+PI)/(2*PI));
const valid=p=>Array.isArray(p) && p.length===3 &&
  p.every((v,i)=>Number.isFinite(v) && Math.abs(v)<=(i===2?1e9:1e5));

// Initial velocity [u,v,w] in the orthonormal frame. The vertical speed
// w stays fixed while the horizontal velocity rotates through w*t/S.
// Integrating the signed area of this arc gives the extra rise.
export function endpoint([x,y,z],[u,v,w],t) {
  const a=w*t/S,h=a/2;
  const factor=h===0?t:t*sin(h)/h;
  const dx=factor*(u*cos(h)-v*sin(h));
  const dy=factor*(u*sin(h)+v*cos(h));
  const area=Math.abs(a)<.001 ? a*(1-a*a/20)/6 : (a-sin(a))/(a*a);
  return [x+dx,y+dy,z+w*t+((x+dx/2)*dy+(u*u+v*v)*t*t*area/2)/S];
}

// Invert the exponential on its shortest branch |h| < π. Here x,y are
// displacements and z is the excess rise over the straight chord. With
// A=(x²+y²)/(4S²), solve z/S = 2h + A(h - sin(h)cos(h))/sin²(h).
// The RHS is strictly increasing. Bracketing keeps Newton's method safe
// near the vertical cut locus. There, beyond 2πS, a whole circle of
// initial directions ties for shortest path, so no single dot is shown.
export function logarithm(x,y,z) {
  const A=(x*x+y*y)/(4*S*S),target=Math.abs(z)/S;
  if(A<1e-25) return target>2*PI ? null : [0,0,z];
  if(target===0) return [x,y,0];
  let lo=0,hi=PI,h=Math.min(2.6,target/(2+2*A/3));
  for(let i=0;i<60;i++) {
    const s=sin(h),c=cos(h);
    const linear=h<.001;
    const value=linear ? h*(2/3+4*h*h/45) : (h-s*c)/(s*s);
    const error=2*h+A*value-target;
    if(Math.abs(error)<1e-13*(1+target)) break;
    if(error>0) hi=h; else lo=h;
    const derivative=linear ? 2/3+4*h*h/15 : 2*(s-h*c)/(s*s*s);
    let next=h-error/(2+A*derivative);
    if(!(next>lo && next<hi)) next=(lo+hi)/2;
    if(next===h) break;
    h=next;
  }
  // Near π the horizontal chord is tiny. Recover speed from the area
  // instead of dividing two tiny quantities by one another.
  if(h>2.9 && target-2*h>1e-5) {
    const s=sin(h)*Math.sign(z),c=cos(h);
    const length=2*S*h*Math.sqrt((target-2*h)/(h-sin(h)*c));
    const a=length/Math.hypot(x,y);
    return [a*(c*x+s*y),a*(c*y-s*x),2*S*h*Math.sign(z)];
  }
  h*=Math.sign(z);
  const a=h/Math.tan(h);
  return [a*x+h*y,a*y-h*x,2*S*h];
}
export function logFrom([x,y,z],[a,b,c]) {
  return logarithm(a-x,b-y,c-z-(x+a)*(b-y)/(2*S));
}

const home=()=>focus({position:[3.5,5.5,7.5],heading:0,pitch:0},center);
// Looking down half a cell rotates the apparent tangent directions
// by 1/4 radian. Compensate so they align with the angle overlay.
const corner=()=>({position:[S/2,0,S/2],heading:PI/4-.25,pitch:-PI/2});
function turn(pose,yaw,pitch) {
  return {...pose,heading:wrap(pose.heading+yaw),pitch:clamp(pose.pitch+pitch,-PI/2,PI/2)};
}
function move(pose,{right=0,forward=0,lift=0}) {
  const velocity=frame(pose).world([right,0,forward]);
  velocity[2]+=lift;
  const position=endpoint(pose.position,velocity,1);
  if(!valid(position)) return pose;
  // Keep the eye on the tangent of an uninterrupted flight. A pure
  // vertical lift has no horizontal tangent to follow, so retain yaw.
  const angle=Math.hypot(velocity[0],velocity[1])<1e-13?0:velocity[2]/S;
  return {...pose,position,heading:wrap(pose.heading-angle)};
}
function pointAt(pose,direction,distance) {
  return endpoint(pose.position,frame(pose).world(direction),distance);
}
function images(pose,p) {
  const v=logFrom(pose.position,p);
  if(!v) return [];
  const distance=norm(v);
  return distance<1e-9 ? [] : [{direction:frame(pose).local(scale(v,1/distance)),distance}];
}
function focus(pose,p) {
  let v=logFrom(pose.position,p);
  if(!v || norm(v)<.05) {
    const [x,y,z]=pose.position;
    pose={...pose,position:[x+(x>0?-1.5:1.5),y,z]};
    v=logFrom(pose.position,p);
  }
  return {...pose,heading:Math.atan2(v[0],v[1]),pitch:Math.atan2(v[2],Math.hypot(v[0],v[1]))};
}
function mix(a,b,t) {
  if(t<=0) return a;
  if(t>=1) return b;
  const v=logFrom(a.position,b.position);
  const position=v ? endpoint(a.position,v,t) : a.position.map((x,i)=>x+t*(b.position[i]-x));
  return {position,heading:a.heading+wrap(b.heading-a.heading)*t,pitch:a.pitch+t*(b.pitch-a.pitch),roll:mixRoll(a,b,t)};
}

// In the next cell, align the bottom ring with the axes and the top
// ring with the diagonals. In Nil rotations preserve z - xy/(2S) in
// coordinates relative to the center, so restore that shear here.
const center=[0,1.5*S,S/2];
const examples=twoRings(4,(a,level)=>{
  const radius=S*Math.SQRT2/4,x=radius*cos(a),y=radius*sin(a);
  return [x,center[1]+y,center[2]+level*S/4+x*y/(2*S)];
},PI/8,PI/4);

export const model={
  id:'nil-v1',name:'Nil',axes:['X','Y','Z'],exampleName:'Twisted squares',examples,
  home,corner,move,turn,focus,mix,images,pointAt,
  reverse:pose=>turn(pose,PI,-2*pose.pitch),
  pointValid:valid,coordinates:p=>[...p],fromCoordinates:p=>valid(p)?[...p]:null,
  samePoint:(p,q)=>p.every((v,i)=>Math.abs(v-q[i])<1e-8),
  observerPoint:pose=>[...pose.position],
  chartAxes(pose) {return [[1,0,0],[0,1,0],[0,0,1]].map(frame(pose).local);}
};
