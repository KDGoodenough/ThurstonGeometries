// Radially project the boundary of a cube to S² or a four-cube to S³.
// Each pair is a face coordinate and the first subdivision that uses it.
// At maximum depth the six equal intervals are 4/3 as wide as eighths.
// Retain the outer pair in the four-interval preview, so the grid grows
// without shifting any existing lines or the points attached to them.
export const sphericalOffset=2/3;
const knots=[[-1,1],[-sphericalOffset,4],[-1/3,6],[0,2],[1/3,6],[sphericalOffset,4],[1,1]];
export const verticalIntervals={1:1,2:2,4:4,6:8};

export function gridWeights(depth) {
  const ramp=(start,length)=>Math.max(0,Math.min(1,(depth-start)/length));
  return {1:1,2:ramp(2,.75),4:ramp(2.75,.75),6:ramp(3.5,.5)};
}

export function sphericalDivisions(depth) {
  const weights=gridWeights(depth);
  return [6,4,2,1].find(n=>weights[n]>0);
}

export function verticalDivisions(depth) {
  return verticalIntervals[sphericalDivisions(depth)];
}

// Enumerate just the boundary, eliminating duplicate nodes and lines at
// shared faces. The original tiling supplies the level-one corners.
function boundary(n,dimensions,visit,includeCorners=false) {
  const axis=knots.filter(([,level])=>level<=n);
  const point=[];
  function walk(outer,level) {
    if(point.length===dimensions) {
      if(outer && (includeCorners || outer<dimensions)) visit(point,level);
      return;
    }
    for(const [t,first] of axis) {
      point.push(t);
      walk(outer+Number(first===1),Math.max(level,first));
      point.pop();
    }
  }
  walk(0,1);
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
