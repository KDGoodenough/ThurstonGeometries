import {frame,turn,reverse,focusDirection} from '../../core/orientation.js';
import {carryFrame,fly,glide} from '../bundle-transport.js';
import {pentagon,twoRings} from '../patterns.js';
import {scale} from '../../core/vector.js';

// Unit tangent bundle of the Poincare disk with the Sasaki metric, lifted
// so turns are real numbers. Positions [x,y,t] use disk coordinates and an
// unwrapped angle t. Tangent components use orthonormal horizontal axes
// and fibre speed, all in physical units. The metric divided by R² is
// 4|dz|²/(1-|z|²)² + (dt + 2 Im(conj(z)dz)/(1-|z|²))².
export const R=9;
export const PERIOD=Math.PI/2;
const PI=Math.PI,TAU=2*PI;
const MAX_RADIUS=9;
const square=(x,y)=>x*x+y*y;

// Translate the origin to p by the Mobius transformation
// (p+w)/(1+conj(p)w). The derivative rotates a direction by -2 arg(den).
export function translate(p,x,y,t) {
  const a=1+p[0]*x+p[1]*y,b=p[0]*y-p[1]*x,h=a*a+b*b;
  const u=x+p[0],v=y+p[1];
  return [(a*u+b*v)/h,(a*v-b*u)/h,t-2*Math.atan2(b,a)];
}

export function relative(p,q) {
  const a=1-p[0]*q[0]-p[1]*q[1],b=p[1]*q[0]-p[0]*q[1],h=a*a+b*b;
  const x=q[0]-p[0],y=q[1]-p[1];
  return [(a*x+b*y)/h,(a*y-b*x)/h,q[2]-p[2]-2*Math.atan2(b,a)];
}

// Signed horizontal rotation of the frame follows the direction of the
// projected geodesic. Holding W advances one geodesic even when it bends.
export function advance(p,v,axes) {
  let [x,y,c]=v;
  x/=R;y/=R;c/=R;
  const k=x*x+y*y-c*c, w=Math.sqrt(Math.abs(k))*.5;
  let C,S;
  if(w<1e-6) { C=1+k/8; S=.5+k/48; }
  else if(k>0) { C=Math.cosh(w); S=Math.sinh(w)/(2*w); }
  else { C=Math.cos(w); S=Math.sin(w)/(2*w); }
  const b=c*S,d=C*C+b*b;
  let phase=Math.atan2(b,C);
  if(k<0) phase+=TAU*Math.round((Math.sign(c)*w-phase)/TAU);
  const localTurn=2*c-2*phase;
  const u=S*(C*x+b*y)/d,h=S*(C*y-b*x)/d;
  const position=translate(p,u,h,p[2]+localTurn);
  if(!axes) return {position};
  // This is position[2] - p[2] - 2*c. Avoid subtracting large angles
  // after many turns, so even small frame changes survive.
  const azimuth=-2*(phase+Math.atan2(p[0]*h-p[1]*u,1+p[0]*u+p[1]*h));
  return {position,frame:carryFrame(axes,v,-1/R,azimuth)};
}
export function expAt(p,vector) {return advance(p,vector).position;}

// Principal inverse. Let h be half the base distance, D=cosh(h) and
// C=D cos(delta). Solve 2D sin(delta) f(C) - delta = t/2 for delta.
// On the first branch the derivative is >=1. Keep a bracket for large
// turns, with series at the junction between circular and hyperbolic motion.
function f(C) {
  const u=C-1;
  if(Math.abs(u)<1e-4) return 1+u*(-1/3+u*(2/15-u*2/35));
  return C>1 ? Math.acosh(C)/Math.sqrt(C*C-1) : Math.acos(C)/Math.sqrt(1-C*C);
}
// Near a complete loop C approaches -1, so acos(C) loses the
// information that determines horizontal speed. Solve directly for
// s = π - acos(C), preserving the small sine even close to the axis.
// This branch is outside the visible wire patch for most observers.
function longTurn(x,y,t,D,a) {
  let lo=0,hi=PI/2,u,s,ratio;
  for(let i=0;i<100;i++) {
    s=(lo+hi)/2;
    const h=Math.sin(s);
    u=Math.atan2(Math.hypot(a,h),-Math.cos(s));
    ratio=a/h;
    const error=2*(PI-s)*Math.hypot(1,ratio)-u-Math.abs(t)/2;
    if(Math.abs(error)<1e-14*Math.abs(t) || s===lo || s===hi) break;
    if(error>0) lo=s; else hi=s;
  }
  u*=Math.sign(t);
  const c=Math.cos(u),b=Math.sin(u),factor=2*R*(PI-s)*ratio*D/a;
  return [factor*(c*x-b*y),factor*(c*y+b*x),R*(t/2+u)];
}
// At very large distances the disk point rounds onto the unit circle.
// The chart transition can still supply log(D). Set v = tan(delta) and
// use acosh(C) = log(2C) up to O(C^-2) to avoid ever forming D itself.
function distantRay(x,y,t,logD) {
  const h=logD+Math.LN2;
  let v=t/(4*h-2);
  for(let i=0;i<12;i++) {
    const a=2*(h-Math.log(Math.hypot(1,v)));
    const residual=a*v-Math.atan(v)-t/2;
    if(Math.abs(residual)<1e-12) break;
    v-=residual/(a-2+1/(1+v*v));
  }
  const factor=2*R*(h-Math.log(Math.hypot(1,v)));
  return [factor*(x-v*y),factor*(y+v*x),R*(t/2+Math.atan(v))];
}
export function logOrigin([x,y,t],logD) {
  const r2=x*x+y*y;
  if(r2<1e-24) return [0,0,t*R];
  if(logD>60) return distantRay(x,y,t,logD);
  const D=logD===undefined ? 1/Math.sqrt(Math.max(Number.EPSILON,1-r2)) : Math.exp(logD);
  const a2=r2*D*D,half=Math.abs(t)/2;
  if(half>PI*(D-.5)) return longTurn(x,y,t,D,Math.sqrt(a2));
  let lo=0,hi=PI/2;
  let u=Math.min(half/(2*D*f(D)-1),hi*.94);
  for(let i=0;i<30;i++) {
    const C=D*Math.cos(u),F=f(C);
    const residual=2*D*Math.sin(u)*F-u-half;
    if(Math.abs(residual)<1e-11) break;
    if(residual>0) hi=u; else lo=u;
    const g=Math.abs(C-1)<1e-5 ? 1/3-(C-1)/5 : (C*F-1)/(C*C-1);
    const next=u-residual/(1+2*a2*g);
    u=next>lo && next<hi ? next : (lo+hi)/2;
  }
  u*=Math.sign(t);
  const co=Math.cos(u),si=Math.sin(u),factor=2*R*D*f(D*co);
  return [factor*(co*x-si*y),factor*(co*y+si*x),R*(t/2+u)];
}
export const logAt=(p,q)=>logOrigin(relative(p,q));

function fromCoordinates([X,Y,Z]) {
  const d=Math.hypot(X,Y),s=d ? Math.tanh(d/(2*R))/d : 0;
  if(d>MAX_RADIUS*R+1e-8 || Math.abs(Z)>1e6) return null;
  return [X*s,Y*s,Z/R];
}
function coordinates([x,y,t]) {
  const r=Math.hypot(x,y),s=r ? 2*R*Math.atanh(r)/r : 0;
  return [x*s,y*s,R*t];
}
const pointValid=p=>Array.isArray(p) && p.length===3 && p.every(Number.isFinite)
  && square(p[0],p[1])<=Math.tanh(MAX_RADIUS/2)**2+1e-13 && Math.abs(p[2]*R)<=1e6;
const samePoint=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2])<1e-10;

export {frame};
const move=(pose,delta)=>fly(pose,delta,advance,pointValid);
function pointAt(pose,direction,distance) {
  return expAt(pose.position,scale(frame(pose).world(direction),distance));
}
function images(pose,q) {
  const v=logAt(pose.position,q),distance=Math.hypot(...v);
  if(distance<1e-8 || !Number.isFinite(distance)) return [];
  return [{direction:scale(frame(pose).local(v),1/distance),distance}];
}
function focus(pose,p) {
  if(samePoint(pose.position,p)) {
    const away=move(pose,{right:1.5});
    pose=away===pose ? move(pose,{right:-1.5}) : away;
  }
  return focusDirection(pose,frame(pose).local(logAt(pose.position,p)));
}
const mix=(a,b,t)=>glide(a,b,t,logAt,advance,pointValid);
const home=()=>focus({position:[0,0,0],heading:0,pitch:0},center);
// A reflection across the next pentagon side moves the origin by two
// inradii. It also turns the fibre by π + 2a, or -π/5 modulo its period.
const a=2*PI/5,d=Math.tanh(pentagon.inradius);
const center=[d*Math.cos(a),d*Math.sin(a),PI+2*a-4*PERIOD];
// Halfway to the corners in the base, a quarter period above and below.
// The lower pentagon faces corners, the upper one faces side midpoints.
const radius=Math.tanh(pentagon.radius/4);
const examples=twoRings(5,(angle,level)=>
  translate(center,radius*Math.cos(angle),radius*Math.sin(angle),center[2]+level*PERIOD/4),
  PI/10,PI/5);
export const slModel={
  name:'SL₂(ℝ) cover',id:'sl2-cover-v1',axes:['X','Y','Z'],exampleName:'Staggered pentagons',examples,
  home,turn,move,mix,focus,reverse,
  coordinates,fromCoordinates,observerPoint:pose=>[...pose.position],
  pointValid,samePoint,images,pointAt,R
};
