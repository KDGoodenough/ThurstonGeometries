import {horizon} from '../depth.js';
import {R,inverse,lookup,absolute} from './geodesic.js';
import {model,copyImages} from './model.js';

// The rows of P = [[c,s],[-s,c]] are orthonormal eigenvectors of M.
// Thus diag(λ,1/λ) P = P M where M = [[2,1],[1,1]] is integral with
// determinant one. Moving up one level maps the planar lattice onto
// itself. The repeat group consists of left translations by
// (L P (i,j), k H), i,j,k integers.
const phi=(1+Math.sqrt(5))/2,c=1/Math.hypot(1,1/phi),s=c/phi;
export const L=11,H=R*Math.log(phi*phi);
export const planar=(i,j)=>[L*(c*i+s*j),L*(c*j-s*i)];
export function layer([x,y,z],k=Math.round(z/H)) {
  const a=Math.exp(k*H/R);
  return [(c*x/a-s*y*a)/L,(s*x/a+c*y*a)/L,z/H-k];
}
export function translate([x,y,z],i,j,k) {
  const [u,v]=planar(i,j),a=Math.exp(k*H/R);
  return [u+a*x,v+y/a,z+k*H];
}

// For an eye in layer k, compute in that layer's frame. This avoids
// searching an exponentially stretched lattice in world coordinates.
export const reach=1.6*R;
export const repeat={
  reach,isSource:model.samePoint,
  explanation:'One level up, X coordinates multiply by about 2.618 and Y coordinates divide by the same factor. This returns the tilted lattice of corners to itself. Each cell carries one copy of your point.',
  range:depth=>horizon(depth,reach,model.range),
  prepare(eye,depth=1) {
    const reach=this.range(depth),layers=Math.floor(reach/H+1);
    const [u,v,w]=layer(eye),a=Math.exp(-w*H/R);
    const bound=Math.cosh(reach/R);
    return p=>{
      // First fold into a reference cell. Integer translations discard
      // any whole number of horizontal periods before changing height.
      const [m,n,h]=layer(p);
      const [x,y]=planar(m-Math.round(m),n-Math.round(n));
      const results=[];
      for(let k=-layers;k<=layers;k++) {
        const z=H*(h+k-w)/R;
        if(Math.abs(z)>reach/R) continue;
        const b=Math.exp(k*H/R),q=a*Math.exp(-z/2);
        const [i0,j0]=layer([x*b,y/b,0]);
        const du=i0-u-Math.round(i0-u),dv=j0-v-Math.round(j0-v);
        // In centered coordinates X,Y, cosh(d) >= cosh(z)+(X²+Y²)/2.
        // For a fixed vertical path, horizontal energy is minimized at
        // constant momenta. Replacing both mobility integrals by their
        // maximum gives the 2D hyperbolic lower bound.
        const radius2=2*(bound-Math.cosh(z));
        const count=Math.ceil(Math.sqrt(radius2)*R/L*Math.max(q,1/q)+.5);
        for(let i=-count;i<=count;i++) for(let j=-count;j<=count;j++) {
          const [dx,dy]=planar(i+du,j+dv);
          if((dx*q/R)**2+(dy/q/R)**2>radius2+1e-10) continue;
          const d=[dx*a/R,dy/a/R,z];
          let v=lookup(d);
          if(!v) continue;
          let distance=Math.hypot(...v)*R;
          if(Math.abs(distance-reach)<.01 || distance<2) {
            v=inverse(d);
            if(!v) continue;
            distance=R*Math.hypot(...v);
          }
          if(distance<=reach) {
            const image=absolute(eye,d);
            if(!model.pointValid(image)) continue;
            if(model.samePoint(p,image)) results.push(p);
            else {
              copyImages.set(image,{eye,velocity:v});
              results.push(image);
            }
          }
        }
      }
      return results;
    };
  }
};

// Select the chamber just ahead, including when exactly on a face.
// Detect its first exit and bisect along the actual geodesic.
export function hit(pose,ray) {
  const at=t=>model.pointAt(pose,ray,t);
  const ahead=at(1e-5),k=Math.round(ahead[2]/H);
  const [u,v]=layer(ahead,k),i=Math.floor(u),j=Math.floor(v);
  function inside(t) {
    const [x,y,z]=layer(at(t),k);
    const e=1e-10;
    return x>=i-e && x<=i+1+e && y>=j-e && y<=j+1+e && Math.abs(z)<=.5+e;
  }
  for(let t=.25;t<=model.range;t+=.25) {
    if(inside(t)) continue;
    let lo=t-.25,hi=t;
    for(let n=0;n<34;n++) {
      const mid=(lo+hi)/2;
      if(inside(mid)) lo=mid;
      else hi=mid;
    }
    return at(hi);
  }
  return null;
}
