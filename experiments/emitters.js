import {productView} from '../geometry/product/view.js';
import {frame as flatFrame} from '../geometry/euclidean/model.js';
import {sphereFrame,boost,shift} from '../geometry/volume/quadric.js';
import {foldPoint,neighbor} from '../geometry/repeat/hyperbolic.js';
import {horizontalLog,localFrame} from '../geometry/product/model.js';
import {axes,inner} from '../geometry/h2r/model.js';
import {act,fold as foldPlane} from '../geometry/h2r/tiling.js';
import {endpoint,logFrom,S} from '../geometry/nil/model.js';
import {relative,absolute,shoot,lookup,inverse,range} from '../geometry/sol/geodesic.js';
import {local} from '../geometry/sol/model.js';
import {expAt,logAt,frame} from '../geometry/sl2/model.js';
import {apply,fold} from '../geometry/sl2/lattice.js';
import {scale,sub,add} from '../core/vector.js';

const zero=[0,0,0];
// A boost sending the hyperboloid origin to p has spatial block
// I + vvᵀ/(1+w) and bottom row vᵀ,w for p=(v,w). Its first n
// columns form an orthonormal tangent frame, including at the origin.
function boostAxes(p) {
  const v=p.slice(0,-1),w=p.at(-1);
  return v.map((x,i)=>[...v.map((y,j)=>Number(i===j)+x*y/(1+w)),x]);
}

function hyperbolicAxes(p) {
  const steps=[],q=foldPoint(p,steps);
  return boostAxes(q).map(e=>boost(steps.reduceRight(neighbor,e),shift));
}

function sphericalAxes(position) {
  // Right multiplication by i,j,k commutes with every LEFT cell move.
  const [x,y,z,w]=sphereFrame({position,frame:[]}).position;
  return sphereFrame({position,frame:[[w,z,-y,-x],[-z,w,x,-y],[y,-x,w,-z]]},true).frame;
}

function planeAxes(p) {
  const steps=[],q=foldPlane(p,steps);
  steps.reverse();
  return boostAxes(q).map(e=>act(e,steps));
}

function sphereBaseAxes([x,y,z]) {
  const h=Math.hypot(x,z);
  const a=h ? z/h : 1,b=h ? -x/h : 0;
  const u=[a,0,b],v=[y*b,z*a-x*b,-y*a];
  // The six signed permutations used by the S² × ℝ tiling. Use the
  // same rotation on the tangent basis as on the emission center.
  const orbit=([a,b,c])=>[[a,b,c],[b,c,a],[c,a,b],[-b,-a,-c],[-a,-c,-b],[-c,-b,-a]];
  const bases=orbit([x,y,z]),right=orbit(u),north=orbit(v);
  return p=>{
    const i=bases.findIndex(q=>q.every((t,j)=>Math.abs(t-p[j])<1e-9));
    return [right[i],north[i]];
  };
}

function liftAxes(p) {
  const {world,point}=fold(p);
  const angle=p[2]-world.offset-world.sign*point[2];
  const map={center:[p[0],p[1],angle],offset:p[2]-angle,sign:world.sign};
  return ray=>apply(map,ray);
}

// A ray is integrated only once at each radius. Each source transports
// the result through its cell isometry. Projectors return local view
// vectors up to positive scale, as required by the shared pinhole lens.
export function emitter(model,source,rule) {
  const R=model.R;
  if(model.k) {
    const sphere=model.k===1;
    const axes=sphere && rule?.waveAxes ? rule.waveAxes(source,sphericalAxes(source)) :
      sphere ? sphericalAxes : hyperbolicAxes;
    return {
      ray([x,y,z],r) {
        const a=r/R,s=sphere ? Math.sin(a) : Math.sinh(a);
        return [s*x,s*y,s*z,sphere ? Math.cos(a) : Math.cosh(a)];
      },
      at(p) {
        const [u,v,w]=axes(p);
        return ([x,y,z,h])=>p.map((a,i)=>a*h+u[i]*x+v[i]*y+w[i]*z);
      },
      projector:pose=>p=>model.camera(pose,p)
    };
  }
  if(model.id==='sphere-line-v1' || model.id==='hyperbolic-plane-line-v1') {
    const sphere=model.id==='sphere-line-v1';
    const basis=sphere ? sphereBaseAxes(source) : planeAxes;
    return {
      ray([x,y,z],r) {
        const speed=Math.hypot(x,y),t=speed*r/R;
        const s=speed ? (sphere ? Math.sin(t) : Math.sinh(t))/speed : 0;
        return [x*s,y*s,sphere ? Math.cos(t) : Math.cosh(t),z*r];
      },
      at(p) {
        const [u,v]=basis(p);
        return ([x,y,w,z])=>[p[0]*w+u[0]*x+v[0]*y,p[1]*w+u[1]*x+v[1]*y,
          p[2]*w+u[2]*x+v[2]*y,p[3]+z];
      },
      projector(pose) {
        if(sphere) {
          const {local}=localFrame(pose);
          return p=>{
            const h=horizontalLog(pose.position,p);
            return h && local(h,p[3]-pose.position[3]);
          };
        }
        const [right,north]=axes(pose),view=productView(pose);
        return p=>{
          const x=inner(p,right),y=inner(p,north),z=p[3]-pose.position[3];
          const h=Math.hypot(x,y),k=h ? R*Math.asinh(h)/h : R;
          return view.local(k*x,k*y,z);
        };
      }
    };
  }
  switch(model.id) {
    case 'euclidean-v1': return {
      ray:scale,at:p=>d=>add(p,d),
      projector(pose) {
        const {local}=flatFrame(pose);
        return q=>local(sub(q,pose.position));
      }
    };
    case 'nil-v1': return {
      ray:(d,r)=>endpoint(zero,d,r),
      at:([x,y,z])=>([a,b,c])=>[x+a,y+b,z+c+x*b/S],
      projector(pose) {
        const {local}=flatFrame(pose);
        return q=>{
          const v=logFrom(pose.position,q);
          return v && local(v);
        };
      }
    };
    case 'sl2-cover-v1': return {
      ray:(d,r)=>expAt(zero,scale(d,r)),at:liftAxes,
      projector(pose) {
        const {local}=frame(pose);
        return q=>local(logAt(pose.position,q));
      }
    };
    case 'sol-v1': return {
      ray([x,y,z],r) {
        const t=r/R;
        return shoot(x*t,y*t,z*t,Math.max(4,Math.ceil(14*t)));
      },
      at:p=>v=>absolute(p,v),
      projector(pose) {
        const limit=Math.cosh(range);
        return q=>{
          const d=relative(pose.position,q),[x,y,z]=d,a=Math.exp(z);
          if(Math.cosh(z)+(x*x/a+y*y*a)/2>limit) return null;
          const v=lookup(d) ?? inverse(d,true);
          return v && Math.hypot(...v)<=range ? local(pose,v) : null;
        };
      }
    };
    default: throw new Error('This geometry has no particle model.');
  }
}
