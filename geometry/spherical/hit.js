import {mesh} from './mesh.js';
import {cellIndex} from './orbits.js';

const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3];
const unit=v=>{
  const r=Math.hypot(...v);
  return v.map(x=>x/r);
};
const sum=(a,b)=>a.map((x,i)=>x+b[i]);
const EPS=1e-8;
let mirrors;

// A wall with normal m is reached when m·(p cos t + v sin t) = 0.
// Rays in the wall reach their next boundary at a different wall.
export function exitAngle(n,p,v) {
  let best=Infinity;
  function intersect(a,b) {
    if(Math.abs(a)+Math.abs(b)<1e-12) return;
    let t=Math.atan2(a,-b);
    if(t<0) t+=Math.PI;
    if(t>EPS && t<best) best=t;
  }
  if(n===14400) {
    // All chamber walls extend across S³. Their 60 mirrors have the
    // antipodal pairs of 600-cell vertices as normals (the H₄ roots).
    mirrors??=mesh(600).vertices.filter(u=>u.find(x=>x!==0)>0);
    for(const m of mirrors) intersect(dot(m,p),dot(m,v));
  } else {
    // Regular cells are Voronoi regions of their centers. Start a tiny
    // step along the ray to pick the outgoing cell when on a seam.
    const {centers}=mesh(n);
    const c=centers[cellIndex(n,p.map((x,i)=>x+EPS*v[i]))];
    const a=dot(c,p),b=dot(c,v);
    for(const q of centers) if(q!==c) intersect(a-dot(q,p),b-dot(q,v));
  }
  return best;
}

// Negative cofactor vector, so [right, up, forward, position] has det −1.
function rightAxis(a,b,c) {
  const minor=(i,j,k)=>a[i]*(b[j]*c[k]-b[k]*c[j])
    +a[j]*(b[k]*c[i]-b[i]*c[k])+a[k]*(b[i]*c[j]-b[j]*c[i]);
  return unit([-minor(1,2,3),minor(0,2,3),-minor(0,1,3),minor(0,1,2)]);
}

export function edgePose(n) {
  const {vertices,cells,edges,centers}=mesh(n);
  // For a chamber use the half-edge from a 600-cell vertex to an edge
  // midpoint. The five surrounding tetrahedra each supply two chambers.
  const [i,j]=n===14400 ? cells[0] : edges[0];
  const a=vertices[i],b=vertices[j];
  const position=unit(sum(a,b)),forward=unit(b.map((x,k)=>x-a[k]));
  function transverse(q) {
    const s=dot(q,position),t=dot(q,forward);
    return unit(q.map((x,k)=>x-s*position[k]-t*forward[k]));
  }
  // Center the upper wedge on the bisector of its two face directions.
  // A chamber's centroid need not bisect its dihedral angle.
  const up=n===14400
    ? unit(sum(transverse(vertices[cells[0][2]]),transverse(vertices[cells[0][3]])))
    : transverse(centers[cells.findIndex(c=>c.includes(i) && c.includes(j))]);
  return {position,frame:[rightAxis(up,forward,position),up,forward]};
}
