import {deepHorizon} from '../depth.js';
import {hyperbolic as H} from '../curved/model.js';
import {boost,shift} from '../curved/frame.js';
import {faces as axes,normal,neighbor,relabel,stacks,stackCopies,combine,maxReach} from '../volume/hyperbolic-stacks.js';
export {neighbor,relabel};
export function unstep(p,t) {
  return neighbor(p,relabel(t,t));
}

// Fold by the *paired* maps, not by unadorned face reflections. Only apply
// the tiling's fixed boost at the two world-coordinate boundaries.
export function foldPoint(p,steps) {
  let q=boost(p,-shift);
  for(let i=0;i<100;i++) {
    // A copy at 11 curvature radii has coordinates around 30,000.
    // Rebuild its time coordinate at each step so a tiny norm error
    // cannot grow into a different face choice near the seed cube.
    q[3]=Math.hypot(1,q[0],q[1],q[2]);
    let violation=1e-10,face=0;
    for(const t of axes) {
      const d=H.inner(q,normal(t));
      if(d>violation) {violation=d;face=t;}
    }
    if(!face) break;
    q=unstep(q,face);
    steps?.push(face);
  }
  return q;
}
function unfold(q,steps) {
  for(let i=steps.length-1;i>=0;i--) q=neighbor(q,steps[i]);
  return boost(q,shift);
}

// Keep the lens in the same folded frame as the samples. We can reject
// off-screen point copies before undoing a long series of face crossings.
function viewTest({pose,lens},steps) {
  const [right,up,forward]=pose.frame.map(v=>steps.reduce(unstep,boost(v,-shift)));
  const x=(lens.cx+20)/lens.f,y=(lens.cy+20)/lens.f;
  return p=>{
    const z=H.inner(forward,p);
    return z>0 && Math.abs(H.inner(right,p))<=x*z && Math.abs(H.inner(up,p))<=y*z;
  };
}

const range=2.45,extended=3.35;
const overlap=Math.cosh(extended-.25);
const weights=new WeakMap();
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
  range:depth=>H.R*deepHorizon(depth,range,extended,maxReach),
  // The sparse rows already dim with distance. Fade their ends over
  // a few units so the last visible dots stay close to the slider range.
  fadeWidth:depth=>depth<=2 ? Infinity : 3/Math.min(1,depth-2),
  detailOpacity:position=>weights.get(position) ?? 1,
  prepare(eye,depth=1,view) {
    const reach=deepHorizon(depth,range,extended,maxReach);
    const limit=Math.cosh(Math.min(reach,extended)),farLimit=Math.cosh(reach);
    const steps=[];
    const center=foldPoint(eye,steps);
    const visible=view && viewTest(view,steps);
    const lines=depth>2 ? stacks(center) : null;
    const blend=Math.min(1,(reach-extended)/.3);
    return source=>{
      let patch=patches.get(source);
      if(!patch || (depth>1 && !patch.extended)) {
        patch={points:buildPatch(source,depth),extended:depth>1};
        patches.set(source,patch);
      }
      const result=[];
      // As the horizon expands, crossfade the outermost shell of the
      // dense patch into the sparse stacks. Match shared images in folded
      // coordinates to avoid duplicate dots on overlaps or cell walls.
      const seen=lines && new Map();
      function add(q,weight) {
        const key=Math.round(q[0]*1e5)+','+Math.round(q[1]*1e5)+','+Math.round(q[2]*1e5);
        const prior=seen.get(key);
        if(prior) {
          if(weight>(weights.get(prior) ?? 1)) weights.set(prior,weight);
          return;
        }
        const p=unfold(q,steps);
        seen.set(key,p);
        if(weight<1) weights.set(p,weight);
        result.push(p);
      }
      for(const q of patch.points) {
        const d=-H.inner(center,q);
        if(d>limit || (visible && !visible(q))) continue;
        if(lines && d>overlap) add(q,1-blend*(d-overlap)/(limit-overlap));
        else result.push(unfold(q,steps));
      }
      if(lines) {
        patch.stack??=stackCopies(patch.points[0]);
        for(const {frame,local,axis,weight} of lines) {
          for(const p of patch.stack[axis]) {
            const d=-H.inner(local,p);
            if(d<=overlap || d>farLimit) continue;
            const q=combine(frame,p);
            if(!visible || visible(q)) add(q,weight);
          }
        }
      }
      return result;
    };
  }
};
