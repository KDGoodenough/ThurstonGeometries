import {horizon} from '../depth.js';
import {hyperbolic,spherical} from '../curved/model.js';
import {sphericalExit} from './boundaries.js';

// At an edge of the regular hyperbolic cube the outward unit normals
// have Lorentz product -cos(2π/5). Choose six symmetric face mirrors.
const s=Math.sqrt(Math.cos(2*Math.PI/5)), c=Math.sqrt(1+s*s);
const ratio=s/c;
const axes=[0,1,2], signs=[-1,1];
export const normals=axes.flatMap(axis=>signs.map(sign=>{
  const n=[0,0,0,s];
  n[axis]=sign*c;
  return n;
}));
const inner=hyperbolic.inner;
const linear=(p,a,q,b)=>p.map((x,i)=>x*a+b*q[i]);
export function reflect(p,n) {
  const d=2*inner(p,n);
  return [p[0]-d*n[0],p[1]-d*n[1],p[2]-d*n[2],p[3]-d*n[3]];
}
const normalizeH=p=>p.map(x=>x/Math.sqrt(-inner(p,p)));
const normalizeS=p=>p.map(x=>x/Math.hypot(...p));
const along=(frame,v)=>frame[0].map((x,i)=>v[0]*x+v[1]*frame[1][i]+v[2]*frame[2][i]);

// A fixed isometry places the home camera away from a face. It acts on
// the tiling only and is inverted for the preset observer.
export const shift=.38;
export function boost(p,t) {
  const [x,y,z,w]=p,a=Math.cosh(t),b=Math.sinh(t);
  return [x,y,a*z+b*w,a*w+b*z];
}
function raise(pose,t) {
  return {position:boost(pose.position,t),frame:pose.frame.map(v=>boost(v,t))};
}

export function foldCell(observer,ray) {
  let {position,frame}=raise(observer,-shift);
  let probe=ray ? linear(position,1,along(frame,ray),1e-8) : position;
  for(let i=0;i<80;i++) {
    const n=normals.find(v=>inner(probe,v)>1e-11);
    if(!n) break;
    position=reflect(position,n);
    frame=frame.map(e=>reflect(e,n));
    probe=reflect(probe,n);
  }
  return {position,frame};
}

function hyperbolicHit(pose,ray) {
  const {position,frame}=foldCell(pose,ray);
  const velocity=along(frame,ray);
  let best=1;
  for(const n of normals) {
    const t=-inner(position,n)/inner(velocity,n);
    if(t>1e-8 && t<best) best=t;
  }
  return best<1 ? hyperbolic.pointAt(pose,ray,hyperbolic.R*Math.atanh(best)) : null;
}
// A fixed rotation of the honeycomb frames a complete cell face at the
// home heading. Always transform the eye and all three camera axes together.
function rotate(p,t,i,j) {
  const c=Math.cos(t),s=Math.sin(t),q=p.slice();
  q[i]=c*p[i]-s*p[j];
  q[j]=s*p[i]+c*p[j];
  return q;
}
export function sphereFrame(pose,toWorld=false) {
  const map=toWorld
    ? p=>rotate(rotate(p,.62,1,2),-.32,0,1)
    : p=>rotate(rotate(p,.32,0,1),-.62,1,2);
  return {position:map(pose.position),frame:pose.frame.map(map)};
}
function sphericalHit(pose,ray) {
  const local=sphereFrame(pose);
  const t=sphericalExit(local.position,along(local.frame,ray));
  return Number.isFinite(t) ? spherical.pointAt(pose,ray,spherical.R*t) : null;
}

function patch(seed,cutoff) {
  const seen=new Set(),out=[],limit=Math.cosh(cutoff);
  function append(mid,points,n) {
    if(mid[3]>limit) return;
    // At cutoff 5.05, |xyz| < 79. Pack quantized midpoints into three
    // signed 17-bit fields to avoid allocating a string per candidate.
    // Midpoints of distinct edges are separated by much more than 1/800.
    const id=Math.round(mid[0]*800)+131072*(Math.round(mid[1]*800)+131072*Math.round(mid[2]*800));
    if(seen.has(id)) return;
    seen.add(id);
    out.push({mid,points:n ? points.map(p=>reflect(p,n)) : points});
  }
  for(const {mid,points} of seed) append(mid,points);
  for(let i=0;i<out.length;i++) {
    const {mid,points}=out[i];
    for(const n of normals) append(reflect(mid,n),points,n);
  }
  return out;
}

// Keep the default mesh small. The larger one is built only once,
// when the user requests more distant edges.
const meshes=[];
export function hyperbolicMesh(extended=false) {
  const index=Number(extended);
  if(meshes[index]) return meshes[index];
  const edges=[],faces=[];
  for(const free of axes) {
    const [i,j]=axes.filter(x=>x!==free);
    for(const a of signs) for(const b of signs) {
      const point=t=>{
        const p=[0,0,0,1];
        p[i]=a*ratio; p[j]=b*ratio; p[free]=t*ratio;
        return normalizeH(p);
      };
      edges.push({mid:point(0),points:[point(-1),point(1)]});
    }
    for(const a of signs) {
      const point=(x,y)=>{
        const p=[0,0,0,1];
        p[free]=a*ratio; p[i]=x*ratio; p[j]=y*ratio;
        return normalizeH(p);
      };
      faces.push({mid:point(0,0),points:[point(-1,0),point(1,0),point(0,-1),point(0,1)]});
    }
  }
  // A folded eye can be 1.227R from the seed cell center. Render a
  // surrounding patch large enough for that offset at either horizon.
  const mesh={edges:patch(edges,extended ? 5.05 : 4.25),faces:meshes[0]?.faces ?? patch(faces,3.45)};
  meshes[index]=mesh;
  return mesh;
}

// Radially project the boundary of the four-dimensional cube to S³.
// There are 8 cells, 24 faces, 32 edges and 16 distinct vertices.
export function sphericalMesh() {
  const edges=[],faces=[];
  const vertices=Array.from({length:16},(_,i)=>[1,2,4,8].map(bit=>i&bit ? .5 : -.5));
  for(let i=0;i<16;i++) for(const bit of [1,2,4,8]) {
    if(i&bit) continue;
    const a=vertices[i],b=vertices[i+bit];
    edges.push({mid:normalizeS(linear(a,1,b,1)),points:[a,b]});
    for(const other of [1,2,4,8]) if(other>bit && !(i&other)) {
      const c=vertices[i+other],d=vertices[i+other+bit];
      const points=[];
      for(let i=1;i<8;i++) {
        const t=i/8;
        for(const [p,q] of [[a,b],[c,d],[a,c],[b,d]]) points.push(normalizeS(linear(p,1-t,q,t)));
      }
      faces.push({mid:normalizeS(linear(a,1,d,1)),points});
    }
  }
  return {edges,faces,vertices};
}
const sphereMesh=sphericalMesh();

export const sphericalCells={
  tint:'#c9aeff',name:'Spherical cubes',count:3,plural:'cubes',short:'3 cubes per edge',
  description:'Eight curved cubes fill S³. They come from projecting the boundary of a four-dimensional cube onto S³. Three cubes meet at each edge.',
  hit:sphericalHit,
  edge:()=>sphereFrame(spherical.corner(0),true),
  draw(observer,wire,details,depth=1) {
    const pose=sphereFrame(observer);
    // The antipodal edges have identical projected images via the long
    // path. Render each direction once, weighted by its nearer branch.
    for(const detail of [true,false]) {
      if(detail && !details) continue;
      for(const {points,mid} of detail ? sphereMesh.faces : sphereMesh.edges) {
        const d=Math.acos(Math.max(-1,Math.min(1,spherical.inner(pose.position,mid))))/depth;
        const alpha=detail ? .33*Math.exp(-.34*d*d) : .97*Math.exp(-.29*d*d);
        for(let i=0;i<points.length;i+=2) {
          wire.edge(spherical.camera(pose,points[i]),spherical.camera(pose,points[i+1]),alpha,detail);
        }
      }
    }
  }
};

export const hyperbolicCells={
  tint:'#7be7ef',name:'Hyperbolic cubes',count:5,plural:'cubes',short:'5 cubes per edge',
  description:'Five cubes meet at each edge. Each face is a hyperbolic square. The viewer fades distant edges to keep the nearest cells readable.',
  hit:hyperbolicHit,
  edge:()=>raise(hyperbolic.corner(0),shift),
  draw(observer,wire,details,depth=1) {
    const pose=foldCell(observer);
    const mesh=hyperbolicMesh(depth>1);
    for(const detail of [true,false]) {
      if(detail && !details) continue;
      const limit=detail ? Math.min(1,depth)*2.18 : horizon(depth,3,3.8);
      const bound=Math.cosh(limit);
      for(const {mid,points} of detail ? mesh.faces : mesh.edges) {
        const ch=-inner(pose.position,mid);
        if(ch>=bound) continue;
        const d=Math.acosh(Math.max(1,ch));
        const alpha=detail ? .27*(1-(d/limit)**2) : .97*(1-(d/limit)**2)**1.45;
        for(let i=0;i<points.length;i+=2) {
          wire.edge(hyperbolic.camera(pose,points[i]),hyperbolic.camera(pose,points[i+1]),alpha,detail);
        }
      }
    }
  }
};
