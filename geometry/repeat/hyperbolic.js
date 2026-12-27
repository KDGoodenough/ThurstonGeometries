import {horizon} from '../depth.js';
import {hyperbolic as H} from '../curved/model.js';
import {normals,reflect,boost,shift} from '../volume/quadric.js';

// Faces are signed axes ±1, ±2, ±3. Each neighbor map is a cube symmetry
// followed by reflection through the indicated face. The two reversals
// preserve handedness together. These pairings close all five-step edge
// cycles, including the orientation of the returning cube (see tests).
const axes=[1,-1,2,-2,3,-3];
const normal=t=>normals[2*(Math.abs(t)-1)+Number(t>0)];
// Images of the three positive coordinate axes under the inverse symmetry.
const labels={
  1:[-2,1,-3], '-1':[3,2,1],
  2:[1,3,2],   '-2':[2,-1,-3],
  3:[1,3,2],   '-3':[3,2,1]
};
export const relabel=(t,u)=>Math.sign(u)*labels[t][Math.abs(u)-1];
const signed=(p,i)=>i>0 ? p[i-1] : -p[-i-1];

export function neighbor(p,t) {
  const [a,b,c]=labels[t];
  return reflect([signed(p,a),signed(p,b),signed(p,c),p[3]],normal(t));
}
export function unstep(p,t) {
  return neighbor(p,relabel(t,t));
}

// Fold by the *paired* maps, not by unadorned face reflections. Only apply
// the tiling's fixed boost at the two world-coordinate boundaries.
export function foldPoint(p,steps) {
  let q=boost(p,-shift);
  for(let i=0;i<100;i++) {
    let violation=1e-10,face=0;
    for(const t of axes) {
      const d=H.inner(q,normal(t));
      if(d>violation) {violation=d;face=t;}
    }
    if(!face) break;
    q=unstep(q,face);
    steps?.push(face);
  }
  // Recover the time component after large Lorentz boosts.
  q[3]=Math.hypot(1,q[0],q[1],q[2]);
  return q;
}
function unfold(q,steps) {
  for(let i=steps.length-1;i>=0;i--) q=neighbor(q,steps[i]);
  return boost(q,shift);
}

const range=2.45,extended=3.35;
// In curvature-radius units the cube's circumradius is < 1.23. A ball
// covering every possible folded observer is reusable across the whole trip.
const patches=new WeakMap();

function buildPatch(source,depth) {
  const bound=Math.cosh((depth>1 ? extended : range)+1.23);
  const queue=[],seen=new Set();
  function insert(q) {
    if(q[3]>bound) return;
    // At a fixed edge or vertex several group elements can give one dot.
    const key=Math.round(q[0]*1e7)+','+Math.round(q[1]*1e7)+','+Math.round(q[2]*1e7);
    if(seen.has(key)) return;
    seen.add(key);
    queue.push(q);
  }
  insert(foldPoint(source));
  // Complete within bound: any point outside the central cube has a
  // distance-decreasing inverse step. Reading these steps backwards from
  // the cube gives a path to the point which never leaves our ball.
  for(let i=0;i<queue.length;i++) {
    for(const t of axes) insert(neighbor(queue[i],t));
  }
  return queue;
}
export const hyperbolicRepeat={
  explanation:'Each neighboring cube uses a fixed turn. Go around the five cubes sharing an edge and the starting orientation is restored. Copies on shared edges can coincide.',
  reach:H.R*range,
  // The squared Lorentz chord is 4 sinh²(d/(2R)). Subtract the points
  // before the inner product to resolve the source even near the 110-unit
  // precision limit, where raw components can be tens of thousands.
  isSource(p,q) {
    const x=p[0]-q[0],y=p[1]-q[1],z=p[2]-q[2],w=p[3]-q[3];
    return x*x+y*y+z*z-w*w<4e-12;
  },
  range:depth=>H.R*horizon(depth,range,extended),
  prepare(eye,depth=1) {
    const limit=Math.cosh(horizon(depth,range,extended));
    const steps=[];
    const center=foldPoint(eye,steps);
    return source=>{
      let patch=patches.get(source);
      if(!patch || (depth>1 && !patch.extended)) {
        patch={points:buildPatch(source,depth),extended:depth>1};
        patches.set(source,patch);
      }
      const result=[];
      for(const q of patch.points) {
        if(-H.inner(center,q)<=limit) result.push(unfold(q,steps));
      }
      return result;
    };
  }
};
