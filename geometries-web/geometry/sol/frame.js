import {R} from './geodesic.js';

// The rows of P = [[c,s],[-s,c]] are orthonormal eigenvectors of M.
// Thus diag(λ,1/λ) P = P M where M = [[2,1],[1,1]] is integral with
// determinant one. Moving up one level maps the planar lattice onto
// itself. The repeat group consists of left translations by
// (L P (i,j), k H), i,j,k integers.
const phi=(1+Math.sqrt(5))/2,c=1/Math.hypot(1,1/phi),s=c/phi;
export {c,s};
export const L=11,H=R*Math.log(phi*phi);
export const planar=(i,j)=>[L*(c*i+s*j),L*(c*j-s*i)];
export function layer([x,y,z],k=Math.round(z/H)) {
  const a=Math.exp(k*H/R);
  return [(c*x/a-s*y*a)/L,(s*x/a+c*y*a)/L,z/H-k];
}
