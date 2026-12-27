// The reference plane is z = 0. Every vertex below is a unit ambient
// 4-vector. Projective interpolation stays on the geodesic after normalization.
import { hyperbolic, spherical } from './model.js';

const key = p => [p[0],p[1],p[3]].map(x=>Math.round(x*1e5)).join(',');
const interpolate = (a,b,t) => a.map((v,i)=>v*(1-t)+b[i]*t);
const signs = [[-1,-1],[1,-1],[1,1],[-1,1]];

function normalize(model,p) {
  const scale=1/Math.sqrt(Math.abs(model.inner(p,p)));
  return p.map(x=>x*scale);
}

function cube() {
  const faces=[];
  for(const fixed of [0,1,3]) {
    const [u,v]=[0,1,3].filter(i=>i!==fixed);
    for(const s of [-1,1]) {
      const corners=signs.map(([x,y])=>{
        const p=[0,0,0,0];
        p[fixed]=s; p[u]=x; p[v]=y;
        return normalize(spherical,p);
      });
      faces.push({corners,center:normalize(spherical,interpolate(corners[0],corners[2],.5))});
    }
  }
  return faces;
}

// The center, side midpoint and corner of a {4,5} square form a right
// triangle with angles pi/4, pi/5 and pi/2. r is the inradius in units of R.
const ch=Math.cos(Math.PI/5)/Math.sin(Math.PI/4);
const sh=Math.sqrt(ch*ch-1);
const normals=[[ch,0,0,sh],[-ch,0,0,sh],[0,ch,0,sh],[0,-ch,0,sh]];
function mirror(p,n) {
  const factor=2*hyperbolic.inner(p,n);
  return p.map((x,i)=>x-factor*n[i]);
}

function hyperbolicPatch() {
  const corners=signs.map(([x,y])=>normalize(hyperbolic,[x*sh/ch,y*sh/ch,0,1]));
  const faces=[{center:[0,0,0,1],corners}];
  const seen=new Set([key(faces[0].center)]);
  for(let i=0;i<faces.length;i++) {
    for(const n of normals) {
      const center=mirror(faces[i].center,n);
      if(center[3]>Math.cosh(5.8) || seen.has(key(center))) continue;
      seen.add(key(center));
      faces.push({center,corners:faces[i].corners.map(p=>mirror(p,n))});
    }
  }
  return faces;
}

// Recenter a finite drawing patch by symmetries of the infinite tiling.
// Only the drawing frame is folded. Markers stay in their world coordinates.
export function fold(pose) {
  let {position,frame}=pose;
  for(let count=0;count<64;count++) {
    const n=normals.find(v=>hyperbolic.inner(position,v)>1e-10);
    if(!n) break;
    position=mirror(position,n);
    frame=frame.map(e=>mirror(e,n));
  }
  return {position,frame};
}

const cache=new Map();
export function tiling(model) {
  if(cache.has(model)) return cache.get(model);
  const faces=model.k>0 ? cube() : hyperbolicPatch();
  const vertices=new Map(),edges=new Map();
  for(const face of faces) {
    const c=face.corners;
    for(let i=0;i<4;i++) {
      const a=c[i],b=c[(i+1)%4],id=[key(a),key(b)].sort().join('|');
      vertices.set(key(a),a);
      if(!edges.has(id)) edges.set(id,{a,b,mid:normalize(model,interpolate(a,b,.5))});
    }
    // Light subdivisions are independent of the actual tile boundaries.
    face.details=[];
    if(face.center[3]<Math.cosh(3.9)) {
      for(let j=1;j<8;j++) {
        const t=j/8;
        face.details.push([interpolate(c[0],c[1],t),interpolate(c[3],c[2],t)],
                          [interpolate(c[0],c[3],t),interpolate(c[1],c[2],t)]);
      }
    }
  }
  const mesh={faces,edges:[...edges.values()],vertices:[...vertices.values()]};
  cache.set(model,mesh);
  return mesh;
}
