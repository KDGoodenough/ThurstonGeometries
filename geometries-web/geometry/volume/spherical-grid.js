// The boundary of a cube projects radially to S², and the boundary of a
// four-cube projects to S³. Both grids reveal the same nested levels.
export function gridWeights(depth) {
  const ramp=(start,length)=>Math.max(0,Math.min(1,(depth-start)/length));
  return {1:1,2:ramp(2,.75),4:ramp(2.75,.75),8:ramp(3.5,.5)};
}

export function sphericalDivisions(depth) {
  const weights=gridWeights(depth);
  return [8,4,2,1].find(n=>weights[n]>0);
}

// A coarser line is also a line of every finer dyadic subdivision.
// Give it the weight of the first grid it appears in.
export function gridLevel(index,n) {
  while(n>1 && index.every(t=>t%2===0)) {
    n/=2;
    index=index.map(t=>t/2);
  }
  return n;
}

// Enumerate just the boundary, eliminating duplicate nodes and lines at
// shared faces. The original tiling supplies the level-one corners.
function boundary(n,dimensions,visit,includeCorners=false) {
  const index=[];
  function walk(outer) {
    if(index.length===dimensions) {
      if(outer && (includeCorners || outer<dimensions))
        visit(index.map(t=>2*t/n-1),gridLevel(index,n));
      return;
    }
    for(let i=0;i<=n;i++) {
      index.push(i);
      walk(outer+Number(i===0 || i===n));
      index.pop();
    }
  }
  walk(0);
}

const normalize=p=>{
  const length=Math.hypot(...p);
  return p.map(x=>x/length);
};

// Holding all but one coordinate fixed traces a great-circle arc.
export function subdivisionLines(n,dimensions=4,includeEdges=false) {
  const lines=[];
  for(let free=0;free<dimensions;free++) {
    boundary(n,dimensions-1,(fixed,level)=>{
      const point=t=>normalize([...fixed.slice(0,free),t,...fixed.slice(free)]);
      lines.push({a:point(-1),mid:point(0),b:point(1),level});
    },includeEdges);
  }
  return lines;
}

export function subdivisionNodes(n,dimensions=4) {
  const nodes=[];
  boundary(n,dimensions,(point,level)=>nodes.push({p:normalize(point),level}));
  return nodes;
}
