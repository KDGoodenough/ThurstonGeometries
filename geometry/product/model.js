import {orient,frame,lookAxes,mixOrientation} from '../../core/orientation.js';
import {productView} from './view.js';
import {sphericalOffset} from '../volume/spherical-grid.js';
import {twoRings} from '../patterns.js';
import {add,sub,dot,scale,norm,unit,cross} from '../../core/vector.js';

export const R=10;
export const SIDE=R*Math.acos(1/3);
const PI=Math.PI;
const verticalLimit=1e10;
const base=p=>p.slice(0,3);
const mix=(a,s,b,t)=>add(scale(a,s),scale(b,t));
const tangent=(p,v)=>sub(v,scale(p,dot(v,p)));

// Position = a unit vector on the sphere and an independent physical height.
// Transport the horizontal basis along great circles, then resolve the
// camera relative to this basis and the line direction.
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
// A tangent vector on the sphere stores the bearing. Express changes
// relative to it to avoid a coordinate seam or a pole in the sphere.
function withBearing(pose,{heading,pitch,roll}) {
  const right=unit(mix(pose.right,Math.cos(heading),north(pose),-Math.sin(heading)));
  return {...pose,right,pitch,roll};
}
function reframe(pose,columns) {
  return withBearing(pose,orient({},columns.map(frame(pose).world)));
}
function turn(pose,yaw,pitch) {return reframe(pose,lookAxes(yaw,pitch));}
function reverse(pose) {return turn(pose,PI,0);}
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
  const {horizontal,vertical}=localFrame(pose).world([right,lift,forward]);
  if(Math.abs(pose.position[3]+vertical)>verticalLimit) return pose;
  return travel(pose,horizontal,vertical);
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
  const [x,y,z]=localFrame(pose).local(h,p[3]-pose.position[3]);
  return turn(pose,Math.atan2(x,z),Math.atan2(y,Math.hypot(x,z)));
}
function interpolate(a,b,t) {
  if(t<=0) return a;
  if(t>=1) return b;
  const delta=horizontalLog(a.position,b.position) ?? scale(north(a),PI*R);
  const height=b.position[3]-a.position[3];
  const end=travel(a,delta,height);
  const yaw=Math.atan2(-dot(b.right,north(end)),dot(b.right,end.right));
  return withBearing(travel(a,scale(delta,t),height*t),mixOrientation(a,{...b,heading:yaw},t));
}

// Align both squares with matching grid vertices on the +Y cube face.
// The two heights are independent of the spherical subdivision.
const ringRadius=Math.SQRT2*sphericalOffset;
const examples=twoRings(4,(a,level)=>[
  ...unit([ringRadius*Math.cos(a),1,ringRadius*Math.sin(a)]), SIDE*(.5+level/4)
],PI/4);

export const product={
  id:'sphere-line-v1',name:'Sphere × line',axes:['X','Y','Z'],exampleName:'Stacked spherical squares',examples,
  home,corner,reverse,move,turn,reframe,focus,mix:interpolate,chartAxes,
  observerPoint:pose=>[...pose.position],pointValid,samePoint,coordinates,fromCoordinates,
  images,pointAt,gridHit,foot:p=>[...base(p),0],R
};
