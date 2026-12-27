// The boundary of [-1,1]^4 covers S³ by radial projection. Hold one
// coordinate at ±1 and divide the other three into intervals. Varying
// just one coordinate traces a great-circle arc after normalization.
// A shared face belongs to two cubes, so generate each whole line once.
export function sphericalDivisions(depth) {
  return depth>3.5 ? 8 : depth>2.75 ? 4 : depth>2 ? 2 : 1;
}

export function subdivisionLines(n) {
  const lines=[];
  for(let free=0;free<4;free++) {
    const fixed=[0,1,2,3].filter(i=>i!==free);
    for(let i=0;i<=n;i++) for(let j=0;j<=n;j++) for(let k=0;k<=n;k++) {
      const index=[i,j,k];
      const boundary=index.filter(m=>m===0 || m===n).length;
      // No outer coordinate means a line inside the four-cube. Three
      // outer coordinates mean one of the original 32 edges.
      if(boundary===0 || boundary===3) continue;
      const p=[0,0,0,0];
      fixed.forEach((axis,m)=>p[axis]=2*index[m]/n-1);
      const point=t=>{
        p[free]=t;
        const length=Math.hypot(...p);
        return p.map(x=>x/length);
      };
      lines.push({a:point(-1),mid:point(0),b:point(1),
        level:lineLevel(index,n)});
    }
  }
  return lines;
}

// A coarser line is also a line of every finer dyadic subdivision.
// Give it the weight of the first grid it appears in.
function lineLevel(index,n) {
  while(n>2 && index.every(t=>t%2===0)) {
    n/=2;
    index=index.map(t=>t/2);
  }
  return n;
}

export function subdivisionNodes(n) {
  const nodes=[];
  for(let i=0;i<=n;i++) for(let j=0;j<=n;j++)
    for(let k=0;k<=n;k++) for(let l=0;l<=n;l++) {
      const index=[i,j,k,l];
      const boundary=index.filter(m=>m===0 || m===n).length;
      if(!boundary || boundary===4) continue;
      const p=index.map(t=>2*t/n-1),length=Math.hypot(...p);
      nodes.push({p:p.map(x=>x/length),level:lineLevel(index,n)});
    }
  return nodes;
}
