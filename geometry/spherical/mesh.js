// The vertices of a regular 4-polytope lie on the unit 3-sphere.
// A cell center is the unit normal to the supporting hyperplane in R⁴.
// Meshes use local coordinates, independent of the camera and radius.
const axes=[0,1,2,3],signs=[1,-1];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3];
function center(vertices,ids) {
  const p=[0,0,0,0];
  for(const i of ids) for(let d=0;d<4;d++) p[d]+=vertices[i][d];
  const r=Math.hypot(...p);
  return p.map(x=>x/r);
}
const signedAxes=axes.flatMap(i=>signs.map(s=>axes.map(j=>i===j?s:0)));
const corners=Array.from({length:16},(_,i)=>axes.map(j=>(i&(1<<j)) ? .5 : -.5));
const octahedra=[...signedAxes,...corners];

function goldenVertices() {
  // 24 Hurwitz units plus the 96 even permutations with independent signs.
  const phi=(1+Math.sqrt(5))/2, vertices=octahedra.slice();
  function permute(order,rest,parity) {
    if(rest.length) {
      rest.forEach((v,i)=>permute([...order,v],rest.filter(x=>x!==v),parity^(i&1)));
    } else if(!parity) {
      for(const a of signs) for(const b of signs) for(const c of signs) {
        const p=[0,a/2,b*phi/2,c/(2*phi)];
        vertices.push(order.map(i=>p[i]));
      }
    }
  }
  permute([],axes,0);
  return vertices;
}

// Join nearest neighbors. If the dual vertices are known, the vertices
// maximizing the dot product with each of them form the corresponding cell.
// For the 600-cell we instead enumerate the tetrahedral cliques once.
function regular(vertices,centers) {
  const cos=Math.max(...vertices.slice(1).map(p=>dot(p,vertices[0])));
  const edges=[],cells=[],next=vertices.map(()=>[]);
  for(let i=0;i<vertices.length;i++) for(let j=i+1;j<vertices.length;j++) {
    if(dot(vertices[i],vertices[j])<cos-1e-10) continue;
    edges.push([i,j]);
    next[i].push(j);
  }
  if(centers) {
    for(const c of centers) {
      const scores=vertices.map(p=>dot(c,p)), highest=Math.max(...scores);
      const cell=[];
      scores.forEach((v,i)=>{if(v>highest-1e-10) cell.push(i);});
      cells.push(cell);
    }
  } else {
    for(const [a,b] of edges) {
      const common=next[b].filter(i=>next[a].includes(i));
      for(const c of common) for(const d of common) {
        if(next[c].includes(d)) cells.push([a,b,c,d]);
      }
    }
    centers=cells.map(ids=>center(vertices,ids));
  }
  return {vertices,edges,cells,centers};
}

function chambers(base) {
  // One chamber for each nested vertex ⊂ edge ⊂ face ⊂ tetrahedron.
  // Consecutive groups of 24 belong to one parent tetrahedron. Share the
  // centers of edges and faces across tetrahedra, in increasing dimension.
  const vertices=base.vertices.slice(), edges=[], cells=[];
  const mids=new Map(), faces=new Map(), n=vertices.length;
  for(const [a,b] of base.edges) {
    const m=vertices.push(center(vertices,[a,b]))-1;
    mids.set(a*n+b,m);
    edges.push([a,m],[b,m]);
  }
  // Each triangular face is shared by two tetrahedra.
  const firstCenter=vertices.length+2*base.cells.length;
  base.cells.forEach((tetra,i)=>{
    const t=firstCenter+i;
    for(const v of tetra) edges.push([v,t]);
    for(const omit of tetra) {
      const [a,b,c]=tetra.filter(v=>v!==omit);
      const key=(a*n+b)*n+c, fresh=!faces.has(key);
      if(fresh) faces.set(key,vertices.push(center(vertices,[a,b,c]))-1);
      const f=faces.get(key);
      if(fresh) edges.push([a,f],[b,f],[c,f]);
      edges.push([f,t]);
      for(const [u,v,third] of [[a,b,c],[a,c,b],[b,c,a]]) {
        const e=mids.get(u*n+v);
        if(fresh) edges.push([e,f]);
        // Each edge of a tetrahedron occurs in two faces. Pick just one.
        if(omit<third) edges.push([e,t]);
        cells.push([u,e,f,t],[v,e,f,t]);
      }
    }
  });
  vertices.push(...base.centers);
  const centers=cells.map(ids=>center(vertices,ids));
  return {vertices,edges,cells,centers};
}

function build(n) {
  switch(n) {
    case 5: {
      // North pole and a tetrahedron at w = −1/4. All pairwise dots are −1/4.
      const k=Math.sqrt(5)/4, vertices=[[0,0,0,1]];
      for(const x of signs) for(const y of signs) vertices.push([x*k,y*k,x*y*k,-.25]);
      return regular(vertices,vertices.map(p=>p.map(x=>-x)));
    }
    case 8:return regular(corners,signedAxes);
    case 16:return regular(signedAxes,corners);
    case 24: {
      const centers=[];
      for(const i of axes) for(const j of axes) if(j>i) {
        for(const a of signs) for(const b of signs) {
          centers.push(axes.map(k=>(k===i?a:k===j?b:0)*Math.SQRT1_2));
        }
      }
      return regular(octahedra,centers);
    }
    case 120:return regular(mesh(600).centers,mesh(600).vertices);
    case 600:return regular(goldenVertices());
    case 14400:return chambers(mesh(600));
    default:throw new RangeError('Unknown spherical tiling');
  }
}

const cache=new Map();
export function mesh(n) {
  if(!cache.has(n)) cache.set(n,build(n));
  return cache.get(n);
}
