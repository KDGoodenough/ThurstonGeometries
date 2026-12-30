import {spherical as S} from '../curved/model.js';
import {sphereFrame} from '../curved/frame.js';
import {sphericalCells} from '../volume/quadric.js';
import {exitAngle,edgePose} from './hit.js';
import {mesh} from './mesh.js';
import {repeatOrbit,orbitAxes} from './orbits.js';
import {sphereModel} from './patterns.js';

export const defaultTiling=120;
export const tilings=[
  [5,'tetrahedra',3,0],
  [8,'cubes',3,0],
  [16,'tetrahedra',4,6],
  [24,'octahedra',3,16],
  [120,'dodecahedra',3,0],
  [600,'tetrahedra',5,72],
  [14400,'chambers',10,722]
].map(([n,plural,count,circles])=>({
  n,plural,count,circles,label:n===14400 ? '14,400 chambers' : n+'-cell'
}));

const local=p=>sphereFrame({position:p,frame:[]}).position;
const world=p=>sphereFrame({position:p,frame:[]},true).position;
const diameter=S.R*Math.PI;
function repetition(n) {
  // A point and every copy are fixed in the world. The camera determines
  // only which copies to draw. Reuse the orbit even on long flights.
  const cache=new WeakMap();
  function orbit(p) {
    if(!cache.has(p)) cache.set(p,repeatOrbit(n,local(p)).map(world));
    return cache.get(p);
  }
  return {
    n,shortOnly:n!==5,reach:diameter/4,isSource:S.samePoint,
    explanation:'Repeat uses the symmetries of this tiling to place the same pattern in every cell. Copies at a shared boundary can coincide.'+
      (n===5 ? ' A dotted ring marks a point seen along the longer path.' : ''),
    range(depth=4) {return depth>=4 ? Infinity : diameter*depth/4;},
    fadeWidth(depth=4) {return Math.max(.01,diameter*(4-depth)/6);},
    prepare(eye,depth=4,view) {
      const reach=this.range(depth);
      const cutoff=Number.isFinite(reach) ? Math.cos(reach/S.R) : -Infinity;
      if(!view && !Number.isFinite(cutoff)) return orbit;
      const frame=view?.pose.frame, lens=view?.lens;
      const sx=lens && (lens.cx+20)/lens.f,sy=lens && (lens.cy+20)/lens.f;
      return p=>orbit(p).filter(q=>{
        if(S.inner(eye,q)<cutoff) return false;
        if(!frame || n===5) return true;
        const z=S.inner(frame[2],q);
        return z>0 && Math.abs(S.inner(frame[0],q))<=sx*z && Math.abs(S.inner(frame[1],q))<=sy*z;
      });
    },
    waveAxes(source,axes) {
      const at=orbitAxes(n,local(source),axes.map(local));
      return q=>at(local(q)).map(world);
    },
    // On dense grids, distance along S³ governs the fade even when a
    // remote point grows again as it approaches the antipode.
    copyStyle(distance) {
      const d=distance/S.R;
      const density=n===14400 ? .23 : n===600 ? .54 : n===120 ? .8 : 1;
      return {opacity:(.14+.86*Math.exp(-.62*d*d))*(.54+.46*density),
        scale:density*(.32+.68*Math.exp(-.36*d*d))};
    }
  };
}

// A full great circle is the intersection of S³ with a plane through 0.
// The six normalized minors of two spanning points identify this plane
// up to sign. Merge the 17,040 chamber edges into whole circles just once.
let fineArcs;
export function chamberArcs() {
  if(fineArcs) return fineArcs;
  const {vertices,edges}=mesh(14400),seen=new Set(),arcs=[];
  for(const [i,j] of edges) {
    const a=vertices[i],b=vertices[j],p=[];
    for(let u=0;u<4;u++) for(let v=u+1;v<4;v++) p.push(a[u]*b[v]-a[v]*b[u]);
    const norm=Math.hypot(...p),sign=Math.sign(p.find(x=>Math.abs(x)>1e-10));
    const key=p.map(x=>Math.round(x*sign*1e7/norm)).join(',');
    if(seen.has(key)) continue;
    seen.add(key);
    // Original 600-cell edges occur first, split at their midpoints.
    if(i<120 && j<840) continue;
    const c=S.inner(a,b),t=b.map((x,k)=>(x-c*a[k])/norm);
    arcs.push([a,t,a.map(x=>-x),t.map(x=>-x)]);
  }
  fineArcs=arcs;
  return arcs;
}

function draw(n,observer,wire,details,depth=4) {
  const pose=sphereFrame(observer);
  const vector=p=>[...S.camera(pose,p),S.inner(pose.position,p)];
  const grid=mesh(n===14400 ? 600 : n);
  const vertices=grid.vertices.map(vector);
  const fog=4/depth,base=n===14400 ? .53 : n>=120 ? .85 : .97;
  const shade=(a,fine)=> {
    const haze=Math.exp(-.45*a*a*fog);
    const near=Math.max(n<=24 ? .3 : 0,Math.min(1,1.3-a*fog/Math.PI));
    return (fine ? .024+.37*haze : .12+base*haze*.9)*near;
  };
  if(n===14400) {
    for(const arc of chamberArcs()) {
      const v=arc.map(vector);
      for(let i=0;i<4;i++) wire.edge(v[i],v[(i+1)%4],.3,true,false,shade);
    }
  }
  for(const [i,j] of grid.edges) {
    const a=vertices[i],b=vertices[j];
    const c=(a[3]+b[3])/Math.sqrt(2+2*S.inner(grid.vertices[i],grid.vertices[j]));
    const alpha=shade(Math.acos(Math.max(-1,Math.min(1,c))),false);
    wire.edge(a,b,alpha,false,details,shade);
  }
}

export function sphericalTiling(n=defaultTiling) {
  const spec=tilings.find(s=>s.n===n);
  if(!spec) throw new RangeError('Unknown spherical tiling');
  const {label,count,plural,circles}=spec;
  const cells={
    ...spec,name:label,tint:'#c9aeff',
    short:n===14400 ? '10 chambers at this edge' : count+' '+plural+' per edge',
    description:n===14400
      ? 'Each tetrahedron of the 600-cell splits into 24 equal copies of one smaller tetrahedron. Its edges have different lengths. The brighter lines trace the parent grid. Edge view shows one of the edges where ten chambers meet.'
      : n+' spherical '+plural+' fill this space. '+(circles
        ? 'The edges join into '+circles+' great circles. You can follow any edge straight through every vertex.'
        : 'Each edge is a straight path in spherical space. At a vertex you have to turn to follow another edge.'),
    hit(observer,ray) {
      const {position,frame}=sphereFrame(observer);
      const v=position.map((_,i)=>frame[0][i]*ray[0]+frame[1][i]*ray[1]+frame[2][i]*ray[2]);
      const t=exitAngle(n,position,v);
      return Number.isFinite(t) ? S.pointAt(observer,ray,S.R*t) : null;
    },
    edge:()=>sphereFrame(edgePose(n),true),
    draw:(...args)=>draw(n,...args),
    // Keep the older radial guide available explicitly for the cube grid.
    subdivided:n===8 ? sphericalCells.draw : undefined
  };
  return {model:sphereModel(n),cells,repeat:repetition(n)};
}
