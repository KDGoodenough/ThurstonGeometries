import {boost,shift,sphereFrame} from '../curved/frame.js';
import {subdivisionLines,subdivisionNodes} from './spherical-grid.js';
import {horizon,deepHorizon} from '../depth.js';
import {hyperbolic,spherical} from '../curved/model.js';
import {sphericalExit} from './boundaries.js';

import {normals,reflect,ratio,stacks,stackEdges} from './hyperbolic-stacks.js';
export {normals,reflect};
const axes=[0,1,2], signs=[-1,1];
const inner=hyperbolic.inner;
const linear=(p,a,q,b)=>p.map((x,i)=>x*a+b*q[i]);
const normalizeH=p=>p.map(x=>x/Math.sqrt(-inner(p,p)));
const normalizeS=p=>p.map(x=>x/Math.hypot(...p));
const along=(frame,v)=>frame[0].map((x,i)=>v[0]*x+v[1]*frame[1][i]+v[2]*frame[2][i]);

export {boost,shift,sphereFrame};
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

// Cache the near and extended meshes independently across camera moves.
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
  const mesh={seed:edges,edges:patch(edges,extended ? 5.05 : 4.25),faces:meshes[0]?.faces ?? patch(faces,3.45)};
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
const volumeLines=subdivisionLines(8),volumeNodes=subdivisionNodes(4);

export const sphericalCells={
  tint:'#c9aeff',name:'Spherical cubes',count:3,plural:'cubes',short:'3 cubes per edge',
  description:'Eight curved cubes fill S³. They come from projecting the boundary of a four-dimensional cube onto S³. Three cubes meet at each original edge. At greater depth you see smaller cells inside the eight cubes. On face uses the original walls.',
  hit:sphericalHit,
  edge:()=>sphereFrame(spherical.corner(0),true),
  draw(observer,wire,details,depth=1) {
    const pose=sphereFrame(observer);
    // Keep near/far contrast even at maximum view depth. The angle to a
    // point ranges from 0 to π, but its camera-vector length is sin(angle)
    // and shrinks again beyond the equator.
    const haze=.72+.56/depth;
    const ramp=(start,length)=>Math.max(0,Math.min(1,(depth-start)/length));
    const halves=ramp(2,.75),quarters=ramp(2.75,.75),eighths=ramp(3.5,.5);
    const shade=(angle,detail)=>detail
      ? (.34-.23*halves)*Math.exp(-.94*angle*angle*haze)
      : .14+.84*Math.exp(-.51*angle*angle*haze);
    const vector=p=>[...spherical.camera(pose,p),spherical.inner(pose.position,p)];
    // Beyond the original horizon the depth slider reveals three nested
    // levels of actual interior lines, independently of face decoration.
    if(halves>0) {
      const shades={
        2:d=>halves*(.11+.69*Math.exp(-.45*d*d*haze)),
        4:d=>quarters*(.075+.54*Math.exp(-.5*d*d*haze)),
        8:d=>eighths*(.035+.31*Math.exp(-.56*d*d*haze))
      };
      const angle=p=>Math.acos(Math.max(-1,Math.min(1,spherical.inner(pose.position,p))));
      for(const {a,b,mid,level} of volumeLines) {
        if((level===4 && !quarters) || (level===8 && !eighths)) continue;
        const lineShade=shades[level];
        wire.edge(vector(a),vector(b),lineShade(angle(mid)),false,false,lineShade);
      }
      for(const {p,level} of volumeNodes) {
        const alpha=shades[level](angle(p))*.82;
        if(alpha>.095) wire.node(vector(p),alpha);
      }
    }
    for(const detail of [true,false]) {
      if(detail && !details) continue;
      for(const {points,mid} of detail ? sphereMesh.faces : sphereMesh.edges) {
        const angle=Math.acos(Math.max(-1,Math.min(1,spherical.inner(pose.position,mid))));
        for(let i=0;i<points.length;i+=2) {
          wire.edge(vector(points[i]),vector(points[i+1]),shade(angle,detail),detail,!detail,shade);
        }
      }
    }
  }
};

// In the last part of the near mesh's fade, continue selected rows of
// cubes toward their vanishing points. Never expand an entire distant shell.
const fullEdgeRange=3.8;
function drawStacks(pose,wire,mesh,reach) {
  const edges=mesh.stacks??=stackEdges(mesh.seed,2*fullEdgeRange);
  const start=fullEdgeRange-.45,near=Math.cosh(start),far=Math.cosh(reach);
  const blend=Math.min(1,(reach-fullEdgeRange)/.5);
  for(const {frame,local,axis,weight} of stacks(pose.position)) {
    // Transform the eye's axes to the stack frame once for all its edges.
    const [right,up,forward]=pose.frame.map(v=>[
      inner(frame[0],v),inner(frame[1],v),inner(frame[2],v),-inner(frame[3],v)
    ]);
    for(const {a,b,mid} of edges[axis]) {
      const ch=-inner(local,mid);
      if(ch<=near || ch>=far) continue;
      const za=inner(forward,a),zb=inner(forward,b);
      if(za<=0 && zb<=0) continue;
      const d=Math.acosh(ch);
      const alpha=.24*weight*Math.min(blend,(d-start)/.45,(reach-d)/.6,fullEdgeRange/d);
      if(alpha<.012) continue;
      wire.edge([inner(right,a),inner(up,a),za],[inner(right,b),inner(up,b),zb],alpha,false,false);
    }
  }
}

export const hyperbolicCells={
  tint:'#7be7ef',name:'Hyperbolic cubes',count:5,plural:'cubes',short:'5 cubes per edge',
  description:'Five cubes meet at each edge. Each face is a hyperbolic square. Beyond 33.5 units the dots follow selected rows of cubes because the number of cells grows so quickly.',
  hit:hyperbolicHit,
  edge:()=>raise(hyperbolic.corner(0),shift),
  draw(observer,wire,details,depth=1) {
    const pose=foldCell(observer);
    const mesh=hyperbolicMesh(depth>1);
    for(const detail of [true,false]) {
      if(detail && !details) continue;
      const limit=detail ? Math.min(1,depth)*2.18 : horizon(depth,3,fullEdgeRange);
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
    if(depth>2) drawStacks(pose,wire,mesh,deepHorizon(depth,3,fullEdgeRange));
  }
};
