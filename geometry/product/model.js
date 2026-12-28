import {mixRoll} from '../../core/roll.js';
import {productView} from './view.js';
import {sphericalOffset} from '../volume/spherical-grid.js';
import {twoRings} from '../patterns.js';
import {add,sub,dot,scale,norm,unit,clamp} from '../../core/vector.js';

export const R=10;
export const SIDE=R*Math.acos(1/3);
const PI=Math.PI;
const verticalLimit=1e10;
const base=p=>p.slice(0,3);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const mix=(a,s,b,t)=>add(scale(a,s),scale(b,t));
const tangent=(p,v)=>sub(v,scale(p,dot(v,p)));

// Position = a unit vector on the sphere and an independent physical height.
// The horizontal frame is transported along great circles. Pitch is measured
// from that frame, making vertical motion independent of where the eye looks.
export function chart([x,y,z]) {
  const u=x/R, v=y/R, cu=Math.cos(u),su=Math.sin(u),cv=Math.cos(v),sv=Math.sin(v);
  return {position:[su*cv,sv,cu*cv,z], right:[cu,0,-su],pitch:0};
}
function fromCoordinates(xyz) {
  if(Math.abs(xyz[0])>PI*R || Math.abs(xyz[1])>PI*R/2) return null;
  return chart(xyz).position;
}
function coordinates([x,y,w,z]) {
  const r=Math.hypot(x,w);
  return [r<1e-12 ? 0 : R*Math.atan2(x,w),R*Math.atan2(y,r),z];
}
const pointValid=p=>Array.isArray(p) && p.length===4 && p.every(Number.isFinite)
  && Math.abs(norm(base(p))-1)<1e-8 && Math.abs(p[3])<=verticalLimit;
const samePoint=(p,q)=>norm(sub(p,q))<1e-9 && Math.abs(p[3]-q[3])<1e-8;
const north=pose=>cross(pose.position,pose.right);
function turn(pose,yaw,pitch) {
  return {...pose,right:unit(mix(pose.right,Math.cos(yaw),north(pose),-Math.sin(yaw))),
          pitch:clamp(pose.pitch+pitch,-PI/2,PI/2)};
}
function reverse(pose) {return turn(pose,PI,-2*pose.pitch);}
// Look down on the two wider squares so their corners remain separate
// and clear the screen edges even on a narrow phone.
function home() {return focus(chart([0,0,1.6*SIDE]),[0,1,0,SIDE/2]);}
function corner(height=10) {
  const p=chart([-PI*R/4,R*Math.asin(1/Math.sqrt(3)),height]);
  return {...p,pitch:-PI/2};
}

export function localFrame(pose) {
  const n=north(pose),view=productView(pose);
  return {
    local(h,z) {
      return view.local(dot(h,pose.right),dot(h,n),z);
    },
    world(ray) {
      const [x,y,vertical]=view.world(ray);
      return {horizontal:mix(pose.right,x,n,y),vertical};
    }
  };
}
function chartAxes(pose) {
  const origin=chart(coordinates(pose.position));
  const {local}=localFrame(pose);
  return [local(origin.right,0),local(north(origin),0),local([0,0,0],1)];
}

// The product exponential is the pair of the two exponential maps.
// Only the part of an axis tangent to the moving great circle rotates.
function travel(pose,horizontal,vertical) {
  const p=base(pose.position), z=pose.position[3]+vertical;
  const length=norm(horizontal);
  if(length<1e-12) return {...pose,position:[...p,z]};
  const t=length/R, v=scale(horizontal,1/length);
  const c=Math.cos(t),s=Math.sin(t);
  const q=unit(mix(p,c,v,s));
  const change=mix(v,c-1,p,-s);
  const right=unit(tangent(q,add(pose.right,scale(change,dot(pose.right,v)))));
  return {...pose,position:[...q,z],right};
}
function move(pose,{right=0,forward=0,lift=0}) {
  const {horizontal,vertical}=localFrame(pose).world([right,0,forward]);
  if(Math.abs(pose.position[3]+vertical+lift)>verticalLimit) return pose;
  return travel(pose,horizontal,lift+vertical);
}
function pointAt(pose,direction,distance) {
  const {horizontal,vertical}=localFrame(pose).world(direction);
  return travel(pose,scale(horizontal,distance),vertical*distance).position;
}

// Use the shortest spherical arc consistently for the guides and dots.
// At the antipode there is a family of equally short horizontal directions.
export function horizontalLog(p,q) {
  const v=tangent(p,q),s=norm(v),c=dot(p,q);
  if(s<1e-11) return c<0 ? null : [0,0,0];
  return scale(v,R*Math.atan2(s,c)/s);
}
function images(pose,q) {
  const h=horizontalLog(pose.position,q);
  if(!h) return [];
  const dz=q[3]-pose.position[3], distance=Math.hypot(norm(h),dz);
  if(distance<1e-9) return [];
  return [{direction:scale(localFrame(pose).local(h,dz),1/distance),distance}];
}
function gridHit(pose,direction) {
  const {horizontal,vertical}=localFrame(pose).world(direction);
  const distance=-pose.position[3]/vertical;
  if(!Number.isFinite(distance) || distance<1e-7 || distance*norm(horizontal)>=PI*R-1e-7) return null;
  const p=pointAt(pose,direction,distance);
  p[3]=0;
  return p;
}
function focus(pose,p) {
  const image=images(pose,p)[0];
  // At the antipode, step along the sphere even if screen-right is vertical.
  if(!image || image.distance<.05) pose=travel(pose,scale(pose.right,1.5),0);
  const h=horizontalLog(pose.position,p);
  const x=dot(h,pose.right),y=dot(h,north(pose));
  const pitch=Math.atan2(p[3]-pose.position[3],norm(h));
  return turn(pose,Math.atan2(x,y),pitch-pose.pitch);
}
function interpolate(a,b,t) {
  if(t<=0) return a;
  if(t>=1) return b;
  const delta=horizontalLog(a.position,b.position) ?? scale(north(a),PI*R);
  const height=b.position[3]-a.position[3];
  const end=travel(a,delta,height);
  const yaw=Math.atan2(-dot(b.right,north(end)),dot(b.right,end.right));
  const pose=turn(travel(a,scale(delta,t),height*t),yaw*t,(b.pitch-a.pitch)*t);
  return {...pose,roll:mixRoll(a,b,t)};
}

// Align both squares with matching grid vertices on the +Y cube face.
// The two heights are independent of the spherical subdivision.
const ringRadius=Math.SQRT2*sphericalOffset;
const examples=twoRings(4,(a,level)=>[
  ...unit([ringRadius*Math.cos(a),1,ringRadius*Math.sin(a)]), SIDE*(.5+level/4)
],PI/4);

export const product={
  id:'sphere-line-v1',name:'Sphere × line',axes:['X','Y','Z'],exampleName:'Stacked spherical squares',examples,
  home,corner,reverse,move,turn,focus,mix:interpolate,chartAxes,
  observerPoint:pose=>[...pose.position],pointValid,samePoint,coordinates,fromCoordinates,
  images,pointAt,gridHit,foot:p=>[...base(p),0],R
};
