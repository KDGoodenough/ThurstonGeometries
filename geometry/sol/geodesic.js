// ds² = exp(-2z/R) dx² + exp(2z/R) dy² + dz². Work in units of R,
// in the orthonormal frame (exp(z/R) ∂x, exp(-z/R) ∂y, ∂z).
import {lieDepth} from '../depth.js';
export const R=14;
export const range=2.5;
export function relative([x,y,z],[u,v,w]) {
  const a=Math.exp(z/R);
  return [(u-x)/(R*a),(v-y)*a/R,(w-z)/R];
}
export function absolute([x,y,z],[u,v,w]) {
  const a=Math.exp(z/R);
  return [x+R*a*u,y+R*v/a,z+R*w];
}

// The cyclic coordinates x,y give conserved momenta p,q. Thus
// x'=p exp(2z), y'=q exp(-2z), z''=q y' - p x'. Integrate on [0,1]
// with classical RK4. Only z and z' influence later derivatives.
export function shoot(p,q,w,n,frame) {
  let x=0,y=0,z=0;
  const h=1/n;
  let a=1;
  for(let i=0;i<n;i++) {
    const k=q*q/a-p*p*a;
    const b=Math.exp(2*z+h*w), l=q*q/b-p*p*b;
    const c=Math.exp(2*z+h*(w+h*k/2)), m=q*q/c-p*p*c;
    const d=Math.exp(2*z+2*h*(w+h*l/2)), j=q*q/d-p*p*d;
    if(frame) for(const axis of frame) {
      // Parallel transport in the left frame is a time-dependent
      // skew rotation. Use the same RK4 abscissae as the sight ray.
      const derivative=(r,v=axis,t=0)=>{
        const u=p*Math.sqrt(r),v0=q/Math.sqrt(r);
        const X=axis[0]+t*v[0],Y=axis[1]+t*v[1],Z=axis[2]+t*v[2];
        return [u*Z,-v0*Z,v0*Y-u*X];
      };
      const A=derivative(a),B=derivative(b,A,h/2),C=derivative(c,B,h/2),D=derivative(d,C,h);
      for(let j=0;j<3;j++) axis[j]+=h*(A[j]+2*B[j]+2*C[j]+D[j])/6;
    }
    x+=a+2*(b+c)+d;
    y+=1/a+2*(1/b+1/c)+1/d;
    z+=h*(w+h*(k+l+m)/6);
    w+=h*(k+2*(l+m)+j)/6;
    a=Math.exp(2*z);
  }
  return [x*p*h/6,y*q*h/6,z];
}
export const steps=v=>Math.max(4,Math.round(80*Math.hypot(...v)));

// Each coordinate plane gives a hyperbolic distance lower bound. Its
// exact log also seeds the full solve, including the vertical deflection.
function factor(c) {
  return c<1.00000001 ? 1 : Math.acosh(c)/Math.sqrt(c*c-1);
}
export function inverse([x,y,z],coarse=false,max=coarse ? 3 : range) {
  const subdivisions=max>3 ? 20 : 10;
  if(Math.abs(z)>max+1e-8) return null;
  const a=Math.exp(z),c=(a+1/a)/2,s=(a-1/a)/2;
  const xx=x*x/(2*a),yy=y*y*a/2;
  if(c+xx+yy>Math.cosh(max)+1e-8) return null;
  const fx=factor(c+xx),fy=factor(c+yy);
  let u=x*fx/a,v=y*fy*a,w=(s+xx)*fx+(s-yy)*fy-z;
  const eps=1e-6;
  for(let i=0;i<13;i++) {
    const size=Math.sqrt(u*u+v*v+w*w);
    if(!(size<(max>3 ? 8 : 4))) return null;
    const n=coarse || i<2 ? subdivisions : steps([u,v,w]);
    const [X,Y,Z]=shoot(u,v,w,n);
    const dx=x-X,dy=y-Y,dz=z-Z,err=dx*dx+dy*dy+dz*dz;
    if(coarse ? err<1e-16 : i>=2 && err<1e-22)
      return size<=max+1e-8 ? [u,v,w] : null;
    if(!coarse && i<2 && err<1e-15) continue;
    // Newton's three columns are the effects of tiny changes in the
    // initial velocity. The Jacobian only needs a coarse integration.
    const m=Math.min(n,subdivisions);
    const [r,t,h]=m===n ? [X,Y,Z] : shoot(u,v,w,m);
    const A=shoot(u+eps,v,w,m), B=shoot(u,v+eps,w,m), C=shoot(u,v,w+eps,m);
    const a=A[0]-r,b=B[0]-r,c=C[0]-r,d=A[1]-t,e=B[1]-t,f=C[1]-t,
          g=A[2]-h,j=B[2]-h,k=C[2]-h;
    const det=a*(e*k-f*j)+b*(f*g-d*k)+c*(d*j-e*g);
    const scale=eps/det;
    const du=scale*(dx*(e*k-f*j)+dy*(c*j-b*k)+dz*(b*f-c*e));
    const dv=scale*(dx*(f*g-d*k)+dy*(a*k-c*g)+dz*(c*d-a*f));
    const dw=scale*(dx*(d*j-e*g)+dy*(b*g-a*j)+dz*(a*e-b*d));
    // Dampen long Newton steps. Near the outer shell a full step can
    // overshoot the branch even for points with a unique inverse.
    const amount=max>3 ? Math.min(1,1.4/Math.hypot(du,dv,dw)) : 1;
    u+=amount*du;
    v+=amount*dv;
    w+=amount*dw;
  }
  return null;
}

// Much of a frame is spent projecting closely-spaced samples of the same
// lines. Cache the inverse exponential on a small, camera-independent grid.
// Coordinates X=x exp(-z/2), Y=y exp(z/2) center the two endpoint heights.
// Reflections and the symmetry (X,Y,z) ↔ (Y,X,-z) reduce to one octant.
// The longest centered horizontal coordinate at the 2.5R horizon
// is 2 sinh(2.5/2) < 3.21. Reserve two extra knots for interpolation.
const side=24;
// Expand signed copies on first use, keeping the inner interpolation
// loop to a few multiply-adds and simple contiguous lookups.
const width=side+1,plane=width*width;
const table=stride=>({stride,cache:new Array(side**3),expanded:new Array(2*width*plane),status:new Int8Array(2*width*plane)});
// Far samples use compressed coordinates, with 21 × .21 > 60/R.
const nearby=table(.16),distant=table(.21);
function knot(i,j,k,index,grid) {
  const {cache,expanded,stride}=grid;
  const x=k<0 ? j : i,y=k<0 ? i : j;
  const key=(Math.abs(k)*side+Math.abs(y))*side+Math.abs(x);
  if(cache[key]===undefined) {
    const z=Math.abs(k)*stride,a=Math.exp(z/2);
    const X=Math.abs(x)*stride,Y=Math.abs(y)*stride;
    cache[key]=grid===nearby ? inverse([X*a,Y/a,z],true) :
      inverse([2*Math.sinh(X/2)*a,2*Math.sinh(Y/2)/a,z],true,6);
  }
  const v=cache[key];
  if(!v) return null;
  const signed=[Math.sign(i)*v[k<0?1:0],Math.sign(j)*v[k<0?0:1],k<0?-v[2]:v[2]];
  expanded[index]=signed;
  return signed;
}
function weights(t) {
  // Cubic Lagrange basis at samples -1, 0, 1, 2.
  return [-t*(t-1)*(t-2)/6,(t+1)*(t-1)*(t-2)/2,-(t+1)*t*(t-2)/2,(t+1)*t*(t-1)/6];
}
// Wire samples can be culled if the 4³ interpolation stencil reaches
// beyond the outer lookup grid. Keep the precise fallback for repeated
// markers, which also use this helper to check their distance.
export function lookup([x,y,z],requireStencil=false,grid=nearby) {
  const {stride,expanded}=grid;
  const a=Math.exp(z/2),w=z/stride;
  const u=grid===nearby ? Math.abs(x/a/stride) : 2*Math.asinh(Math.abs(x/a)/2)/stride;
  const v=grid===nearby ? Math.abs(y*a/stride) : 2*Math.asinh(Math.abs(y*a)/2)/stride;
  if(u>side-3 || v>side-3 || Math.abs(w)>side-3) return null;
  const i=Math.floor(u),j=Math.floor(v),k=Math.floor(w);
  const A=weights(u-i),B=weights(v-j),C=weights(w-k);
  let p=0,q=0,r=0;
  const start=(k+side-1)*plane+j*width+i;
  if(requireStencil && grid.status[start]<0) return null;
  for(let m=0;m<4;m++) {
    for(let n=0;n<4;n++) {
      const row=start+m*plane+n*width,bc=B[n]*C[m];
      for(let l=0;l<4;l++) {
        const f=bc*A[l],t=expanded[row+l] || knot(i+l-1,j+n-1,k+m-1,row+l,grid);
        if(!t) {
          grid.status[start]=-1;
          return requireStencil ? null : inverse([x,y,z],true);
        }
        p+=f*t[0]; q+=f*t[1]; r+=f*t[2];
      }
    }
  }
  if(grid===distant && !grid.status[start]) {
    // Check each interpolation cell at its center once. Cells near a
    // branch change can have valid knots but disagree between them.
    grid.status[start]=1;
    const Z=(k+.5)*stride,S=Math.exp(Z/2);
    const X=2*Math.sinh((i+.5)*stride/2)*S,Y=2*Math.sinh((j+.5)*stride/2)/S;
    const center=lookup([X,Y,Z],true,grid);
    const [u,t,h]=center ? shoot(...center,20) : [Infinity,Infinity,Infinity];
    if(!(Math.hypot((u-X)/S,(t-Y)*S,h-Z)<.015)) {
      grid.status[start]=-1;
      return null;
    }
  }
  return [Math.sign(x)*p,Math.sign(y)*q,r];
}

// In the far field 2 asinh(|X|/2) is bounded by the sight distance,
// even when the uncompressed X grows exponentially. Use the same small
// interpolation grid in these coordinates. Close to the cut locus the
// inverse may change branches. Omit incomplete or unreliable stencils.
export function farLookup(point) {
  const v=lookup(point,true,distant);
  return v && Math.hypot(...v)<=lieDepth/R ? v : null;
}
