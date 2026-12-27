import {figureMesh} from '../geometry/figures.js';
import {radiusFor} from '../geometry/depth.js';
import {emitter} from '../experiments/emitters.js';
import {dot,sub} from '../core/vector.js';
import {clipSegment} from './clip.js';

const colors=['#45dbc4','#718aff','#24a9ed','#aa8af6','#5bcee6','#7c9fe4'];
const near=.001;
const localMeshes=new WeakMap();

// The projections of points on opposite sides of the antipodal meridian
// in S² × R can be a whole circumference apart. Don't bridge that jump.
function continuous(a,b,limit) {
  return a && b && (!limit || Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])<limit);
}

// Clip in camera space before projecting. Even a single vertex behind
// the eye would otherwise flip a face when walking through a solid.
function triangle(ctx,lens,vertices,limit) {
  const [a,b,c]=vertices;
  if(!continuous(a,b,limit) || !continuous(b,c,limit) || !continuous(c,a,limit)) return;
  if(a[2]<near && b[2]<near && c[2]<near) return;
  let previous=c,first=true;
  function vertex(v) {
    const {x,y}=lens.project(v);
    if(first) ctx.moveTo(x,y);
    else ctx.lineTo(x,y);
    first=false;
  }
  for(const p of vertices) {
    if((p[2]>=near)!==(previous[2]>=near)) {
      const t=(near-previous[2])/(p[2]-previous[2]);
      vertex([previous[0]+t*(p[0]-previous[0]),previous[1]+t*(p[1]-previous[1]),near]);
    }
    if(p[2]>=near) vertex(p);
    previous=p;
  }
  if(!first) ctx.closePath();
}

// A closed mesh has an interior side on every face. Determine which
// side faces the observer in the projected mesh, independent of winding.
function facesEye(loop,view,center) {
  const [a,b,c]=[view[loop[0]],view[loop[1]],view[loop[2]]];
  if(!a || !b || !c) return true;
  const [x,y,z]=sub(b,a),[u,v,w]=sub(c,a);
  const normal=[y*w-z*v,z*u-x*w,x*v-y*u];
  return dot(normal,a)*dot(normal,sub(a,center))<=0;
}

function solid(ctx,lens,mesh,view,distances,opacity,strength,copy,limit) {
  if(view.every(p=>!p || p[2]<near)) return;
  const center=[0,0,0];
  for(let i=0;i<distances.length;i++) if(view[i])
    for(let j=0;j<3;j++) center[j]+=view[i][j]/distances.length;
  const faces=mesh.faces.map(({loop,triangles,outline},index)=>({
    index,triangles,outline,front:mesh.faces.length===1 || facesEye(loop,view,center),
    d:loop.reduce((sum,i)=>sum+distances[i],0)/loop.length
  })).sort((a,b)=>b.d-a.d);
  const frontEdges=new Set(faces.filter(f=>f.front).flatMap(f=>f.outline));
  // Draw the far side first. Its outlines show through the front face
  // only to the extent allowed by the selected opacity.
  for(const front of [false,true]) {
    ctx.globalAlpha=opacity*strength;
    for(const face of faces) {
      if(face.front!==front) continue;
      ctx.fillStyle=colors[face.index%colors.length];
      ctx.beginPath();
      for(const [a,b,c] of face.triangles) triangle(ctx,lens,[view[a],view[b],view[c]],limit);
      ctx.fill();
    }
    ctx.beginPath();
    for(const edge of mesh.edges) {
      if(frontEdges.has(edge)!==front) continue;
      for(let j=1;j<edge.length;j++) {
        const a=view[edge[j-1]],b=view[edge[j]];
        if(!continuous(a,b,limit)) continue;
        const clipped=clipSegment(lens,a,b,near);
        if(!clipped) continue;
        const p=lens.project(clipped[0]),q=lens.project(clipped[1]);
        ctx.moveTo(p.x,p.y);
        ctx.lineTo(q.x,q.y);
      }
    }
    if(!copy && front) {
      ctx.lineWidth=4;
      ctx.globalAlpha=.72;
      ctx.strokeStyle='#071632';
      ctx.stroke();
    }
    ctx.lineWidth=copy ? 1.1 : front ? 1.9 : 1.4;
    ctx.globalAlpha=strength*(front ? .98 : .64);
    ctx.strokeStyle=copy ? '#92eadf' : front ? '#dbfffa' : '#cbe5fd';
    ctx.stroke();
  }
}

// Repeat a whole mesh by ONE cell motion. Repeating each corner
// independently would connect unrelated copies across cell boundaries.
export function prepareFigures(ctx,model,pose,lens,rule,depth,opacity) {
  const anchor=model.examples[0].position;
  const space=emitter(model,anchor),project=space.projector(pose);
  const limit=model.id==='sphere-line-v1' ? Math.PI*model.R : 0;
  const distance=p=>model.images(pose,p)[0]?.distance ?? (model.samePoint(pose.position,p)?0:Infinity);
  ctx.save();
  ctx.lineCap='round';
  if(rule) {
    const range=Math.min(1,depth),reach=radiusFor(rule,range);
    const copies=rule.prepare(pose.position,range)(anchor)
      .filter(p=>!rule.isSource(anchor,p))
      .map(p=>({p,d:distance(p)})).filter(({d})=>d<reach)
      .sort((a,b)=>a.d-b.d).slice(0,24);
    for(const {p,d} of copies.reverse()) {
      const mesh=figureMesh(model,d<10?2:1);
      if(!localMeshes.has(mesh)) localMeshes.set(mesh,mesh.positions.map(space.toLocal));
      const transform=space.at(p),world=localMeshes.get(mesh).map(transform);
      const strength=.38*(1-(d/reach)**2);
      solid(ctx,lens,mesh,world.map(project),world.slice(0,model.examples.length).map(distance),
        opacity/100,strength,true,limit);
    }
  }
  ctx.restore();
  // Paint the original after background markers so an opaque face
  // actually covers them. Keep the four to ten editable corners on top.
  const mesh=figureMesh(model),view=mesh.positions.map(project);
  const distances=model.examples.map(p=>distance(p.position));
  // With Repeat off, S³ markers also show the longer great-circle
  // image. Its sight line is exactly opposite the short one.
  const long=model.k===1 && !rule ? view.map(v=>v.map(x=>-x)) : null;
  return foreground=>{
    foreground.save();
    foreground.lineCap='round';
    if(long) solid(foreground,lens,mesh,long,distances.map(d=>2*Math.PI*model.R-d),
      opacity/100,.42,true,limit);
    solid(foreground,lens,mesh,view,distances,opacity/100,1,false,limit);
    foreground.restore();
  };
}
