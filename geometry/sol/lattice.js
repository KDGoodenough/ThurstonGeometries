import {L,H,c,s,planar,layer} from './frame.js';
import {deepHorizon,lieDepth} from '../depth.js';
import {R,inverse,lookup,farLookup,absolute} from './geodesic.js';
import {model,local,copyImages} from './model.js';
import {viewTest} from '../h2r/sampling.js';

export {L,H,planar,layer};
export function translate([x,y,z],i,j,k) {
  const [u,v]=planar(i,j),a=Math.exp(k*H/R);
  return [u+a*x,v+y/a,z+k*H];
}

// For an eye in layer k, compute in that layer's frame. This avoids
// searching an exponentially stretched lattice in world coordinates.
const weights=new WeakMap();
export const reach=1.6*R;
export const repeat={
  reach,isSource:model.samePoint,
  explanation:'One level up, X coordinates multiply by about 2.618 and Y coordinates divide by the same factor. This returns the tilted lattice of corners to itself. Each cell carries one copy of your point.',
  range:depth=>deepHorizon(depth,reach,model.range,lieDepth),
  detailOpacity:p=>weights.get(p)??1,
  prepare(eye,depth=1,view) {
    const visible=view && viewTest(view);
    const reach=this.range(depth),layers=Math.floor(reach/H+1);
    const [u,v,w]=layer(eye),a=Math.exp(-w*H/R);
    const bound=Math.cosh(reach/R),oldBound=Math.cosh(model.range/R);
    const nearLimit=Math.min(reach,model.range);
    // Canonicalize a half-integer seed on the same side even after a
    // large translation introduces a few units of roundoff.
    const nearest=depth<=2 ? Math.round : x=>Math.floor(x+.5+1e-10);
    return p=>{
      // First fold into a reference cell. Integer translations discard
      // any whole number of horizontal periods before changing height.
      const [m,n,h]=layer(p,nearest(p[2]/H));
      const [x,y]=planar(m-nearest(m),n-nearest(n));
      const results=[];
      for(let k=-layers;k<=layers;k++) {
        const z=H*(h+k-w)/R;
        if(Math.abs(z)>reach/R) continue;
        const b=Math.exp(k*H/R),q=a*Math.exp(-z/2);
        const [i0,j0]=layer([x*b,y/b,0]);
        const left=Math.round(i0-u),bottom=Math.round(j0-v);
        const du=i0-u-left,dv=j0-v-bottom;
        // In centered coordinates X,Y, cosh(d) >= cosh(z)+(X²+Y²)/2.
        // For a fixed vertical path, horizontal energy is minimized at
        // constant momenta. Replacing both mobility integrals by their
        // maximum gives the 2D hyperbolic lower bound.
        const layerHeight=Math.cosh(z),radius2=2*(bound-layerHeight);
        // Intersect the centered disk with each lattice row. A square
        // bounding box would grow rapidly at steep viewing angles.
        const j2=(L/R)**2*((q*s)**2+(c/q)**2);
        const slope=(L/R)**2*c*s*(q*q-1/(q*q))/j2;
        const spacing2=(L/R)**4/j2;
        const count=Math.ceil(Math.sqrt(radius2/spacing2)+.5);
        for(let i=-count;i<=count;i++) {
          const center=-dv-slope*(i+du);
          const remaining=radius2+1e-10-spacing2*(i+du)**2;
          if(remaining<0) continue;
          const half=Math.sqrt(remaining/j2);
          for(let j=Math.ceil(center-half);j<=center+half;j++) {
            const [dx,dy]=planar(i+du,j+dv);
            const horizontal2=(dx*q/R)**2+(dy/q/R)**2;
            if(horizontal2>radius2+1e-10) continue;
            const close=layerHeight+horizontal2/2<=oldBound+1e-10;
            // Integer multiples of three form a sublattice invariant
            // under the integral change of basis at every layer.
            const keep=(i-left)%3===0 && (j-bottom)%3===0;
            if(!close && !keep) continue;
            const d=[dx*a/R,dy/a/R,z];
            let velocity=close ? lookup(d) : null;
            let distance=velocity ? Math.hypot(...velocity)*R : Infinity;
            if(Math.abs(distance-nearLimit)<.01 || distance<2) {
              velocity=inverse(d);
              distance=velocity ? R*Math.hypot(...velocity) : Infinity;
            }
            if(depth>2 && distance>model.range && keep) {
              velocity=farLookup(d);
              distance=velocity ? R*Math.hypot(...velocity) : Infinity;
            }
            if(distance<=nearLimit || (keep && distance<=reach)) {
              if(visible && !visible(...local(view.pose,velocity))) continue;
              const image=absolute(eye,d);
              if(!model.pointValid(image)) continue;
              if(model.samePoint(p,image)) results.push(p);
              else {
                if(depth>2 && !keep && distance>model.range-4) weights.set(image,(model.range-distance)/4);
                copyImages.set(image,{eye,velocity});
                results.push(image);
              }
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
