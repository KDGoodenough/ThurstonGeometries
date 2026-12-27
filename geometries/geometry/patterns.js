// The geometry chooses how to map a ring into its own space. In particular,
// a rotation in a tangent plane need not be a rotation of chart coordinates.
export function ring(n,place,phase=0) {
  return Array.from({length:n},(_,i)=>place(phase+i*2*Math.PI/n,i));
}

export function twoRings(n,place,phase=0,twist=0) {
  return [-1,1].flatMap(level=>ring(n,a=>({
    position:place(a,level),color:level>0?'amber':'mint'
  }),phase+level*twist/2));
}

// H² × R and the SL₂ cover use the same right-angled pentagonal base.
// Bisect one fifth of it into right triangles with angles π/5 and π/4.
// Lengths are in curvature radii, independent of the model's chart.
const A=Math.PI/5,B=Math.PI/4;
export const pentagon={
  inradius:Math.acosh(Math.cos(B)/Math.sin(A)),
  radius:Math.acosh(1/(Math.tan(A)*Math.tan(B))),
  side:2*Math.acosh(Math.cos(A)/Math.sin(B))
};
