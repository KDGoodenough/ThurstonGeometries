import {mixRoll} from '../../core/roll.js';
import {productView} from '../product/view.js';
import {pentagon,ring} from '../patterns.js';
import {add,scale,clamp} from '../../core/vector.js';

// Unit hyperboloid (x²+y²-w² = -1) with physical curvature radius R.
// The fourth coordinate is an independent height, in world units.
export const R=10;
const limit=Math.cosh(10);
const {PI,sinh,cosh,asinh,cos,sin,atan2,hypot}=Math;
export const inner=(p,q)=>p[0]*q[0]+p[1]*q[1]-p[2]*q[2];
const pointValid=p=>Array.isArray(p) && p.length===4 && p.every(Number.isFinite)
  && p[2]<=limit+1e-8 && Math.abs(p[2]-hypot(1,p[0],p[1]))<1e-9 && Math.abs(p[3])<=1e9;
const samePoint=(p,q)=>Math.abs(p[3]-q[3])<1e-8 &&
  (p[0]-q[0])**2+(p[1]-q[1])**2-(p[2]-q[2])**2<1e-16;

function fromCoordinates([x,y,z]) {
  const cy=cosh(y/R),p=[sinh(x/R)*cy,sinh(y/R),cosh(x/R)*cy,z];
  return pointValid(p) ? p : null;
}
function coordinates([x,y,,z]) {
  return [R*asinh(x/hypot(1,y)),R*asinh(y),z];
}
function home() {
  return focus({position:[0,0,1,1.1*side],heading:0,pitch:0},center.position);
}
function turn(pose,yaw,pitch) {
  return {...pose,heading:pose.heading+yaw,pitch:clamp(pose.pitch+pitch,-PI/2,PI/2)};
}

// The orthonormal chart axes are parallel and perpendicular to the base
// line. Store just the relative heading to avoid drift of an ambient frame.
export function axes({position:[x,y,w],heading}) {
  const cy=hypot(1,y),X=[w/cy,0,x/cy],Y=[x*y/cy,cy,w*y/cy];
  const c=cos(heading),s=sin(heading);
  return [add(scale(X,c),scale(Y,-s)),add(scale(X,s),scale(Y,c))];
}
function chartAxes(pose) {
  const c=cos(pose.heading),s=sin(pose.heading),{local}=productView(pose);
  return [local(c,s,0),local(-s,c,0),local(0,0,1)];
}
export function unpack(pose,ray) {
  return productView(pose).world(ray);
}

// Apply the exact hyperbolic exponential in a frame translated along X so
// the eye starts at (0,sinh Y,cosh Y). The geodesic tangent transports
// itself. Its bearing change rotates the entire camera by the same angle.
function travel(pose,[right,north,dz]) {
  const [x,y,w,z]=pose.position,t=hypot(right,north)/R;
  if(t<1e-13) return {...pose,position:[x,y,w,z+dz]};
  const ca=cos(pose.heading),sa=sin(pose.heading);
  const a=(ca*right+sa*north)/(t*R),b=(ca*north-sa*right)/(t*R);
  const c=cosh(t),s=sinh(t),cy=hypot(1,y);
  const qx=x*(c+s*b*y/cy)+w*s*a/cy,qy=y*c+cy*b*s;
  const angle=atan2(a*cy,y*s+cy*b*c)-atan2(a,b);
  return {...pose,position:[qx,qy,hypot(1,qx,qy),z+dz],heading:pose.heading+angle};
}
function move(pose,{right=0,forward=0,lift=0}) {
  const delta=unpack(pose,[right,0,forward]);
  delta[2]+=lift;
  const next=travel(pose,delta);
  return pointValid(next.position) ? next : pose;
}
function pointAt(pose,ray,d) {
  return travel(pose,scale(unpack(pose,ray),d)).position;
}

// Hyperbolic logarithm. Using chart differences avoids cancellation for
// tiny displacements far away from the reference point.
function log(pose,q) {
  const [x,y,z]=coordinates(pose.position),[u,v,h]=coordinates(q);
  const dx=(u-x)/R;
  const X=cosh(v/R)*sinh(dx);
  const Y=sinh((v-y)/R)-2*pose.position[1]*cosh(v/R)*sinh(dx/2)**2;
  const c=cos(pose.heading),s=sin(pose.heading),r=hypot(X,Y);
  const k=r ? R*asinh(r)/r : R;
  return [k*(c*X-s*Y),k*(s*X+c*Y),h-z];
}
function images(pose,q) {
  const [x,y,z]=log(pose,q),d=hypot(x,y,z);
  if(d<1e-9) return [];
  return [{direction:scale(productView(pose).local(x,y,z),1/d),distance:d}];
}
function focus(pose,p) {
  if(hypot(...log(pose,p))<.05) {
    const next=move(pose,{right:1.5});
    pose=next===pose ? move(pose,{lift:pose.position[3]>0 ? -1.5 : 1.5}) : next;
  }
  const [x,y,z]=log(pose,p);
  return turn(pose,atan2(x,y),atan2(z,hypot(x,y))-pose.pitch);
}
function interpolate(a,b,t) {
  if(t<=0) return a;
  if(t>=1) return b;
  const delta=log(a,b.position),angle=b.heading-travel(a,delta).heading;
  const pose=turn(travel(a,scale(delta,t)),atan2(sin(angle),cos(angle))*t,(b.pitch-a.pitch)*t);
  return {...pose,roll:mixRoll(a,b,t)};
}
// Step through the side at angle 3π/5 to the middle of the adjacent
// prism. In this transported frame the first corner lies at π/10.
const side=R*pentagon.side;
const center=move({position:[0,0,1,side/2],heading:-PI/10,pitch:0},
  {forward:2*R*pentagon.inradius});
const examples=[
  ...ring(5,a=>({position:pointAt(center,[cos(a),0,sin(a)],.75*R*pentagon.radius),
                 color:'mint'}),PI/10),
  ...[-1,1].map(s=>({position:move(center,{lift:s*3*side/8}).position,color:'amber'}))
];

export const model={
  id:'hyperbolic-plane-line-v1',name:'Hyperbolic plane × line',axes:['X','Y','Z'],exampleName:'Pentagonal bipyramid',examples,
  home,reverse:p=>turn(p,PI,-2*p.pitch),move,turn,focus,mix:interpolate,chartAxes,
  observerPoint:pose=>[...pose.position],pointValid,samePoint,coordinates,fromCoordinates,
  images,pointAt,R
};
