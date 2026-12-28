import {hyperbolic} from '../curved/model.js';
import {cubeSinh as s,cubeRadius as halfStep} from '../curved/frame.js';

// At an edge of the regular hyperbolic cube the outward unit normals
// have Lorentz product -cos(2π/5). Choose six symmetric face mirrors.
const c=Math.sqrt(1+s*s);
export const ratio=s/c;
const circumradius=Math.atanh(Math.sqrt(3)*ratio);
export const normals=[0,1,2].flatMap(axis=>[-1,1].map(sign=>{
  const n=[0,0,0,s];
  n[axis]=sign*c;
  return n;
}));
const inner=hyperbolic.inner;
export function reflect(p,n) {
  const d=2*inner(p,n);
  return [p[0]-d*n[0],p[1]-d*n[1],p[2]-d*n[2],p[3]-d*n[3]];
}
// Faces are signed axes ±1, ±2, ±3. Each neighbor map is a cube symmetry
// followed by reflection through the indicated face. The two reversals
// preserve handedness together. These pairings close all five-step edge
// cycles, including the orientation of the returning cube (see tests).
export const faces=[1,-1,2,-2,3,-3];
export const normal=t=>normals[2*(Math.abs(t)-1)+Number(t>0)];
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

// A full ball grows as exp(2d/R). For the far field keep whole stacks of
// cubes on the geodesics through opposite face centers that pass near the
// observer. Every cube and every copy is a genuine image under the same
// face pairings. The number of samples now grows linearly with the range.
// Draw edges and point images to the same 110-world-unit horizon.
// Translations here use units of the curvature radius.
export const maxReach=110/hyperbolic.R;
const axisRadius=2.2;
const outer=Math.cosh(axisRadius),fadeSpan=outer-Math.cosh(axisRadius-.30);
const identity=Array.from({length:4},(_,j)=>Array.from({length:4},(_,i)=>Number(i===j)));
let roots;

// For each stack choose the cell whose center is nearest the observer.
// The center lies within acosh(cosh(axisRadius)*cosh(halfStep)) of the
// observer, and a folded observer is at most 1.23 from the origin.
const rootLimit=outer*Math.cosh(halfStep);
function buildRoots() {
  const cutoff=Math.cosh(Math.acosh(rootLimit)+circumradius);
  const queue=[],seen=new Set();
  function add(frame) {
    const [x,y,z,w]=frame[3];
    if(w>cutoff) return;
    const id=Math.round(x*100)+8192*(Math.round(y*100)+8192*Math.round(z*100));
    if(seen.has(id)) return;
    seen.add(id);
    queue.push(frame);
  }
  add(identity);
  for(let i=0;i<queue.length;i++) {
    for(const t of faces) add(queue[i].map(v=>neighbor(v,t)));
  }
  return queue;
}
export function stacks(eye) {
  roots??=buildRoots();
  const lines=[];
  for(const frame of roots) {
    const w=-inner(eye,frame[3]);
    if(w>rootLimit) continue;
    const local=[inner(eye,frame[0]),inner(eye,frame[1]),inner(eye,frame[2]),w];
    for(let i=0;i<3;i++) {
      // The closest point on this axis has coordinate atanh(u/w).
      // At an exact tie choose by the *paired* incoming face label, so
      // the same stack is included once no matter which cell was folded.
      const u=local[i],delta=Math.abs(u)-ratio*w;
      if(delta>1e-10) continue;
      const t=Math.sign(u)*(i+1);
      if(Math.abs(delta)<=1e-10 && t>relabel(t,t)) continue;
      const radial=Math.sqrt(Math.max(1,w*w-u*u));
      if(radial>=outer) continue;
      lines.push({frame,local,axis:i,weight:Math.min(1,(outer-radial)/fadeSpan)});
    }
  }
  return lines;
}
export function combine([x,y,z,w],p) {
  const [a,b,c,d]=p;
  return [
    x[0]*a+y[0]*b+z[0]*c+w[0]*d,
    x[1]*a+y[1]*b+z[1]*c+w[1]*d,
    x[2]*a+y[2]*b+z[2]*c+w[2]*d,
    x[3]*a+y[3]*b+z[3]*c+w[3]*d
  ];
}

// Carry a local point along the positive and negative halves of a stack.
// After each crossing, leave by the face opposite the entrance. Include
// a circumradius at either end for points away from their cell centers.
function stackImages(axis,visit) {
  const steps=Math.ceil((maxReach+circumradius+halfStep)/(2*halfStep));
  visit(p=>p,0);
  for(const sign of [-1,1]) {
    const path=[];
    let face=sign*(axis+1);
    for(let n=1;n<=steps;n++) {
      path.push(face);
      face=-relabel(face,face);
      visit(p=>path.reduceRight(neighbor,p),-face);
    }
  }
}
// A point on a wall, edge or vertex can fold to several equivalent
// locations on the seed cube. Choose the same one even if the user
// starts from a copy, so we always continue the same rows of dots.
function representative(p) {
  const queue=[p];
  for(const q of queue) {
    for(const t of faces) {
      if(!(Math.abs(inner(q,normal(t)))<1e-9)) continue;
      const next=neighbor(q,relabel(t,t));
      if(!queue.some(v=>v.every((x,j)=>Math.abs(x-next[j])<1e-8))) queue.push(next);
    }
  }
  return queue.sort((a,b)=>{
    for(let i=0;i<3;i++) {
      const d=Math.round(a[i]*1e7)-Math.round(b[i]*1e7);
      if(d) return d;
    }
    return 0;
  })[0];
}
export function stackCopies(source) {
  const p=representative(source);
  return [0,1,2].map(axis=>{
    const out=[];
    stackImages(axis,apply=>out.push(apply(p)));
    return out;
  });
}
export function stackEdges(seed) {
  return [0,1,2].map(axis=>{
    const out=[];
    stackImages(axis,(apply,entrance)=>{
      for(const {mid,points} of seed) {
        // The preceding cell already supplied the four entrance edges.
        if(entrance && Math.sign(entrance)*mid[Math.abs(entrance)-1]>1e-9) continue;
        out.push({mid:apply(mid),a:apply(points[0]),b:apply(points[1])});
      }
    });
    return out;
  });
}
