import {rotate,dot,norm,unit,scale} from '../core/vector.js';
import {frame,orient,reframe,fractionOfRotation,mixOrientation} from '../core/orientation.js';

const Z=[0,0,1];

// In Nil and the SL₂ cover, the bracket of the two horizontal basis
// vectors has vertical component b = 1/S and -1/R, respectively. Follow
// the horizontal part of the velocity as it turns through azimuth φ.
// In this rotating frame the connection along the geodesic is (b/2) v × ·.
// Transport by the opposite twist, then return to the coordinate frame.
export function carryFrame(axes,v,b,azimuth) {
  const axis=unit(v),twist=-b*norm(v)/2;
  return axes.map(e=>rotate(rotate(e,axis,twist),Z,azimuth));
}

export function fly(pose,{right=0,lift=0,forward=0},advance,valid) {
  const view=frame(pose);
  const v=view.world([right,lift,forward]);
  const step=advance(pose.position,v,[view.right,view.up,view.forward]);
  return valid(step.position) ? orient({...pose,position:step.position},step.frame) : pose;
}

// Interpolate only the rotation left over after carrying the original
// camera to the target. Straight flights then need no correction.
export function glide(a,b,t,log,advance,valid) {
  if(t<=0) return a;
  if(t>=1) return b;
  const v=log(a.position,b.position);
  const start=frame(a),axes=[start.right,start.up,start.forward];
  const mid=v && advance(a.position,scale(v,t),axes);
  if(!mid || !valid(mid.position)) {
    // At a cut locus the shortest path may be ambiguous. A UI transition
    // can still interpolate in the chart without picking one of those rays.
    const position=a.position.map((x,i)=>x+t*(b.position[i]-x));
    return {position,...mixOrientation(a,b,t)};
  }
  const end=advance(a.position,v,axes),target=frame(b);
  const delta=[target.right,target.up,target.forward].map(e=>end.frame.map(f=>dot(e,f)));
  return orient({position:mid.position},reframe(mid,fractionOfRotation(delta,t)).frame);
}
