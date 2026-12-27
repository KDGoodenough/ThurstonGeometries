import {adapter} from '../experiments/transport.js';
import {scale} from '../core/vector.js';

// Vertex indices follow the starting pattern in each model. Keep faces
// explicit so an arbitrary new point can never change the solid.
function bands(n,twist) {
  const ring=Array.from({length:n},(_,i)=>i);
  const faces=[ring,ring.map(i=>i+n)];
  for(const i of ring) {
    const j=(i+1)%n;
    if(twist) faces.push([i,j,i+n],[j,j+n,i+n]);
    else faces.push([i,j,j+n,i+n]);
  }
  return faces;
}
const topology={
  'euclidean-v1':[[0,1,2],[0,2,3],[0,3,1],[1,3,2]],
  'spherical-v1':Array.from({length:8},(_,mask)=>[0,1,2].map(i=>i+((mask>>i)&1)*3)),
  'hyperbolic-v1':[[0,1,2,3,4]],
  'sphere-line-v1':bands(4,false),
  'hyperbolic-plane-line-v1':Array.from({length:5},(_,i)=>[[5,i,(i+1)%5],[6,i,(i+1)%5]]).flat(),
  'nil-v1':bands(4,true),
  'sol-v1':bands(4,false),
  'sl2-cover-v1':bands(5,true)
};

export function hasFigure(model,items) {
  return model.examples.every(({position})=>items.some(p=>model.samePoint(position,p.position)));
}

const cache=new WeakMap();
// Each curved face is spanned by geodesic triangles. Recursively bisect
// sides by exp_p(½ log_p(q)) and reuse shared samples to avoid cracks.
// In the constant-curvature models all sides project to exact straight
// lines in the camera's homogeneous coordinates, so no refinement is needed.
export function figureMesh(model,level=3) {
  if(model.k || model.id==='euclidean-v1') level=0;
  if(!cache.has(model)) cache.set(model,new Map());
  const levels=cache.get(model);
  if(levels.has(level)) return levels.get(level);
  const geometry=adapter(model),positions=model.examples.map(p=>p.position);
  const mids=new Map(),edges=new Map();
  const key=(a,b)=>a<b ? a+','+b : b+','+a;
  function midpoint(a,b) {
    const id=key(a,b);
    if(!mids.has(id)) {
      const p=positions[a],q=positions[b];
      const mid=geometry.exp(p,scale(geometry.log(p,q),.5));
      mids.set(id,positions.length);
      positions.push(mid);
    }
    return mids.get(id);
  }
  function line(a,b,n) {
    if(!n) return [a];
    const m=midpoint(a,b);
    return [...line(a,m,n-1),...line(m,b,n-1)];
  }
  function refine(out,a,b,c,n) {
    if(!n) {out.push([a,b,c]); return;}
    const x=midpoint(a,b),y=midpoint(b,c),z=midpoint(c,a);
    refine(out,a,x,z,n-1);
    refine(out,b,y,x,n-1);
    refine(out,c,z,y,n-1);
    refine(out,x,y,z,n-1);
  }
  const faces=topology[model.id].map(loop=>{
    const triangles=[],outline=[];
    for(const [i,a] of loop.entries()) {
      const b=loop[(i+1)%loop.length];
      if(!edges.has(key(a,b))) edges.set(key(a,b),[...line(a,b,level),b]);
      outline.push(edges.get(key(a,b)));
    }
    for(let i=1;i<loop.length-1;i++) refine(triangles,loop[0],loop[i],loop[i+1],level);
    return {loop,triangles,outline};
  });
  const result={positions,edges:[...edges.values()],faces};
  levels.set(level,result);
  return result;
}
