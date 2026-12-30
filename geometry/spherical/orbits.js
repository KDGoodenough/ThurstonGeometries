import {mesh} from './mesh.js';

const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3];
const near=(a,b)=>Math.abs(a[0]-b[0])<1e-8 && Math.abs(a[1]-b[1])<1e-8 &&
  Math.abs(a[2]-b[2])<1e-8 && Math.abs(a[3]-b[3])<1e-8;

// Neighboring cell centers are mirror images in their shared wall. A
// containing cell therefore maximizes the center dot product. Search only
// the 24 flags inside the containing tetrahedron for the fine subdivision.
export function cellIndex(n,p) {
  const {centers}=mesh(n), start=n===14400 ? 24*cellIndex(600,p) : 0;
  let index=start, best=-Infinity;
  for(let i=start,end=start+(n===14400 ? 24 : n);i<end;i++) {
    const score=dot(p,centers[i]);
    if(score>best) { best=score; index=i; }
  }
  return index;
}

// The simplex vertices form a tight frame: sum v_i v_iᵀ = (5/4) I.
// Cyclically permuting them moves the five opposite cells in the same cycle.
function cycle(p,k) {
  const {vertices}=mesh(5), out=[0,0,0,0];
  for(let i=0;i<5;i++) {
    const a=.8*dot(p,vertices[i]), v=vertices[(i+k)%5];
    for(let j=0;j<4;j++) out[j]+=a*v[j];
  }
  return out;
}

// Quaternions in (x,y,z,w) order, with w the scalar component.
const mul=([a,b,c,d],[x,y,z,w])=>[
  d*x+a*w+b*z-c*y, d*y-a*z+b*w+c*x, d*z+a*y-b*x+c*w, d*w-a*x-b*y-c*z
];
const conj=([x,y,z,w])=>[-x,-y,-z,w];
const identity=[0,0,0,1];
function fifths() {
  const b=mesh(600).vertices.find(v=>Math.abs(v[3]-Math.cos(2*Math.PI/5))<1e-10);
  return [identity,b,mul(b,b),conj(mul(b,b)),conj(b)];
}

// For an ordered flag, express p in its four unit vertices. Their Gram
// matrix is identical for every flag, so keeping these coefficients fixed
// when changing flags is an isometry, even for tangent vectors.
function coefficients(grid,index,p) {
  const cell=grid.cells[index];
  const rows=cell.map(i=>{
    const v=grid.vertices[i];
    return [...cell.map(j=>dot(v,grid.vertices[j])),dot(v,p)];
  });
  // The Gram matrix is positive definite, so all four pivots are positive.
  for(let i=0;i<4;i++) {
    const pivot=rows[i][i];
    for(let j=i;j<5;j++) rows[i][j]/=pivot;
    for(let k=0;k<4;k++) if(k!==i) {
      const t=rows[k][i];
      for(let j=i;j<5;j++) rows[k][j]-=t*rows[i][j];
    }
  }
  return rows.map(row=>row[4]);
}
function combine(vertices,cell,w) {
  const a=vertices[cell[0]],b=vertices[cell[1]],c=vertices[cell[2]],d=vertices[cell[3]];
  const q=[0,0,0,0];
  for(let i=0;i<4;i++) q[i]=w[0]*a[i]+w[1]*b[i]+w[2]*c[i]+w[3]*d[i];
  return q;
}
function chamberOrbit(p,grid) {
  const index=cellIndex(14400,p), w=coefficients(grid,index,p);
  const {vertices,cells}=grid;
  // For a point on a mirror, only the vertices with nonzero coefficients
  // matter. Merge copies on shared walls by those indices, without rounding
  // any position. With at most three active vertices this key is exact.
  const active=[0,1,2,3].filter(i=>Math.abs(w[i])>1e-9);
  if(active.length===4) return cells.map((c,i)=>i===index ? p : combine(vertices,c,w));
  const key=c=>active.reduce((k,i)=>k*vertices.length+c[i],0);
  const seen=new Set([key(cells[index])]), out=[p];
  for(const c of cells) {
    const id=key(c);
    if(seen.has(id)) continue;
    seen.add(id);
    out.push(combine(vertices,c,w));
  }
  return out;
}

// Each group acts transitively on cells with exactly one move per cell.
// Positions are in mesh coordinates. No camera state enters a repeat.
export function repeatOrbit(n,p) {
  const grid=mesh(n);
  if(n===14400) return chamberOrbit(p,grid);
  if(n===5) return [p,...[1,2,3,4].map(k=>cycle(p,k))];
  if(n===16) {
    // All orthants. Omit the redundant sign choices on coordinate walls.
    const out=[p];
    for(let j=0;j<4;j++) if(Math.abs(p[j])>1e-10) {
      for(let i=out.length-1;i>=0;i--) {
        const q=out[i].slice();
        q[j]=-q[j];
        out.push(q);
      }
    }
    return out;
  }
  // Left multiplication by Q8, the binary tetrahedral group, or the
  // binary icosahedral group is free, even at shared vertices and edges.
  const group=n===8 || n===120 ? grid.centers : grid.vertices;
  const out=group.map(a=>mul(a,p));
  if(n===600) {
    // Complete the 120 left moves by five commuting right moves. A cell
    // stabilizer would inject into C5. No order-five permutation of the
    // four vertices exists, and these vertices span R⁴, so it is trivial.
    // Since 5 is prime, the five left orbits are either disjoint or equal.
    for(const b of fifths().slice(1)) {
      const q=mul(p,b);
      if(out.some(v=>near(v,q))) break;
      for(const a of group) out.push(mul(a,q));
    }
  }
  return out;
}

// Transport a wave's directions by the very same isometry as its source.
// At a shared wall several moves may coincide. Prefer the identity at p.
export function orbitAxes(n,p,axes) {
  if(n===14400) {
    const grid=mesh(n), index=cellIndex(n,p);
    const weights=axes.map(v=>coefficients(grid,index,v));
    return q=>{
      if(near(p,q)) return axes;
      const cell=grid.cells[cellIndex(n,q)];
      return weights.map(w=>combine(grid.vertices,cell,w));
    };
  }
  if(n===5) {
    const copies=repeatOrbit(n,p);
    return q=>{
      const k=copies.findIndex(v=>near(v,q));
      if(k<0) throw new RangeError('Position is outside the spherical orbit');
      return k===0 ? axes : axes.map(v=>cycle(v,k));
    };
  }
  if(n===16) return q=>near(p,q) ? axes : axes.map(v=>v.map((x,i)=>
    Math.abs(p[i])>1e-10 && p[i]*q[i]<0 ? -x : x));
  const right=n===600 ? fifths() : [identity];
  return q=>{
    if(near(p,q)) return axes;
    for(const b of right) {
      // Solve q = a p b for the left multiplier a.
      const a=mul(q,conj(mul(p,b)));
      if(n!==600 || mesh(n).vertices.some(v=>near(v,a))) {
        return axes.map(v=>mul(a,mul(v,b)));
      }
    }
    throw new RangeError('Position is outside the spherical orbit');
  };
}
