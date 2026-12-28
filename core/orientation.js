import {rotate,dot,scale,norm,unit,clamp} from './vector.js';
import {rollFrame} from './roll.js';

const axes=[[1,0,0],[0,1,0],[0,0,1]];

// The chart uses X, Y, Z. The controls use right, up, forward. Angles
// are a compact storage format for a full frame, never limits on motion.
export function frame({heading=0,pitch,roll}) {
  const c=Math.cos(heading),s=Math.sin(heading),a=Math.cos(pitch),b=Math.sin(pitch);
  const right=[c,-s,0],up=[-s*b,-c*b,a],forward=[s*a,c*a,b];
  if(roll) {
    const {local}=rollFrame({roll});
    for(let i=0;i<3;i++) [right[i],up[i]]=local([right[i],up[i],forward[i]]);
  }
  return {
    right,up,forward,
    local:v=>[dot(v,right),dot(v,up),dot(v,forward)],
    world:([x,y,z])=>right.map((r,i)=>x*r+y*up[i]+z*forward[i])
  };
}

// Recover roll from the right vector in the plane normal to the gaze.
// At a pole heading and roll describe the same freedom. Use the actual
// right vector to set heading there so no axis snaps to a compass bearing.
export function orient(pose,[right,,forward]) {
  const [x,y,z]=forward,h=Math.hypot(x,y);
  const heading=h<1e-12 ? Math.atan2(-right[1],right[0]) : Math.atan2(x,y);
  const pitch=Math.atan2(z,h);
  const basis=frame({heading,pitch});
  const roll=Math.atan2(dot(right,basis.up),dot(right,basis.right));
  return {...pose,heading,pitch,roll};
}

// Each column gives a new camera axis expressed in the previous camera.
// Ambient frames can have three or four components. Chart-based models
// use their local orthonormal basis instead.
export function reframe(pose,columns) {
  if(!pose.frame) return orient(pose,columns.map(frame(pose).world));
  const [r,u,f]=pose.frame;
  const next=columns.map(([x,y,z])=>r.map((v,i)=>x*v+y*u[i]+z*f[i]));
  return {...pose,frame:next};
}

export function lookAxes(yaw,pitch) {
  const c=Math.cos(yaw),s=Math.sin(yaw),a=Math.cos(pitch),b=Math.sin(pitch);
  return [[c,0,-s],[-s*b,a,-c*b],[s*a,b,c*a]];
}
export function turn(pose,yaw,pitch) {
  return reframe(pose,lookAxes(yaw,pitch));
}
export const reverse=pose=>turn(pose,Math.PI,0);
export function focusDirection(pose,[x,y,z]) {
  return turn(pose,Math.atan2(x,z),Math.atan2(y,Math.hypot(x,z)));
}

// Interpolate the remaining rotation in camera coordinates after carrying
// the frame along the path. This avoids unwinding angles across a pole.
export function fractionOfRotation(columns,t) {
  const [a,b,c]=columns;
  const cosine=clamp((a[0]+b[1]+c[2]-1)/2,-1,1);
  const skew=[b[2]-c[1],c[0]-a[2],a[1]-b[0]];
  let axis=unit(skew);
  if(cosine<-.99999) {
    // At a half turn the skew part vanishes. Recover the axis instead
    // from the largest column of the symmetric part minus cos(angle) I.
    const diag=[a[0],b[1],c[2]],k=diag.indexOf(Math.max(...diag));
    axis=unit(columns.map((v,i)=>(v[k]+columns[k][i])/2-(i===k ? cosine : 0)));
    if(dot(axis,skew)<0) axis=scale(axis,-1);
  }
  const theta=t*Math.atan2(norm(skew)/2,cosine);
  return axes.map(e=>rotate(e,axis,theta));
}
export function mixOrientation(a,b,t) {
  const start=frame(a),end=frame(b);
  const delta=[end.right,end.up,end.forward].map(start.local);
  return orient({},fractionOfRotation(delta,t).map(start.world));
}
