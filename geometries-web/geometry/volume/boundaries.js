// Intersect the ray with its first forward cell wall. If the eye is on
// several walls, use a small forward probe to choose the outgoing chamber.
const EPS=1e-8;

export function nextLevel(value,velocity,step,offset=0) {
  if(Math.abs(velocity)<1e-12) return Infinity;
  const coordinate=(value-offset)/step;
  const nearest=Math.round(coordinate);
  const tolerance=(EPS*Math.abs(velocity)+Number.EPSILON*Math.abs(value)*2)/step;
  const start=Math.abs(coordinate-nearest)<=tolerance ? nearest : coordinate;
  const target=velocity>0 ? Math.floor(start)+1 : Math.ceil(start)-1;
  return (offset+step*target-value)/velocity;
}

// On the unit sphere S^(n-1) the cubic chambers are regions of constant
// signed dominant coordinate. This covers both S² × R caps and S³ cells.
export function sphericalExit(p,v) {
  let axis=0;
  const test=p.map((x,i)=>x+EPS*v[i]);
  for(let i=1;i<p.length;i++) if(Math.abs(test[i])>Math.abs(test[axis])) axis=i;
  const sign=Math.sign(test[axis]);
  let best=Infinity;
  for(let j=0;j<p.length;j++) if(j!==axis) {
    for(const s of [-1,1]) {
      const a=sign*p[axis]-s*p[j], b=sign*v[axis]-s*v[j];
      if(Math.hypot(a,b)<1e-11) continue;
      const t=Math.atan2(a,-b);
      if(t>EPS) best=Math.min(best,t);
    }
  }
  return best;
}
