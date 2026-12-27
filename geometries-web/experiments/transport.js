import {add,sub,dot,norm,unit,scale,clamp} from '../core/vector.js';
import {endpoint,logFrom,S} from '../geometry/nil/model.js';
import {expAt,logAt,R as bundleR} from '../geometry/sl2/model.js';
import {inverse,relative,absolute,shoot,steps,R as solR} from '../geometry/sol/geodesic.js';

// A model supplies log(p,q), exp(p,v), and carry(p,q,v,f,t). Tangent vectors
// are physical components in an orthonormal frame at the indicated point.
// carry advances the entire triad f through fraction t of the geodesic v.
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const Z=[0,0,1];
const X=[1,0,0];
function rotate(v,axis,angle) {
  const c=Math.cos(angle),s=Math.sin(angle);
  return add(add(scale(v,c),scale(cross(axis,v),s)),scale(axis,(1-c)*dot(v,axis)));
}
const flat={
  log:(p,q)=>sub(q,p),
  exp:add,
  carry:(p,q,v,frame,t)=>({position:add(p,scale(v,t)),frame})
};

// S³ and S² × R. Use the orthonormal frame transported radially from the
// closer pole. Reflect the last horizontal axis at the southern pole to
// preserve orientation. World positions and carried vectors stay continuous
// even when this auxiliary frame changes.
function spherical(n,R) {
  const base=p=>p.slice(0,n);
  const height=(p,v,t)=>n===2 ? [p[3]+t*v[2]] : [];
  function basis(p) {
    const sign=p[n]<0 ? -1 : 1;
    return base(p).map((x,i)=>{
      const s=i===n-1 ? sign : 1;
      return [...base(p).map((y,j)=>s*((i===j?1:0)-x*y/(1+Math.abs(p[n])))),-sign*s*x];
    });
  }
  const ambient=(B,v)=>B[0].map((_,j)=>B.reduce((sum,e,i)=>sum+v[i]*e[j],0));
  const inner=(a,b)=>a.reduce((sum,x,i)=>sum+x*b[i],0);
  function advance(p,v,t,frame,target) {
    const B=basis(p), d=norm(base(v)), u=d ? scale(v,1/d) : [0,0,0];
    const c=Math.cos(t*d/R),s=Math.sin(t*d/R),dir=ambient(B,u);
    // Avoid changing tangent frames at the equator due to roundoff.
    const position=t===1 && target ? target : [...dir.map((x,i)=>c*p[i]+s*x),...height(p,v,t)];
    if(!frame) return {position};
    const end=basis(position);
    return {position,frame:frame.map(e=>{
      // Only the component along the great circle tangent needs to turn.
      const along=inner(base(e),u);
      const w=ambient(B,e).map((x,j)=>x+along*((c-1)*dir[j]-s*p[j]));
      return [...end.map(a=>inner(a,w)),...e.slice(n)];
    })};
  }
  return {
    log(p,q) {
      const w=basis(p).map(e=>inner(e,q)),s=norm(w),c=inner(p.slice(0,n+1),q);
      if(s<1e-10 && c<0) throw Error('Opposite points on a sphere have many shortest paths. Choose a different vertex.');
      const factor=s ? R*Math.atan2(s,c)/s : 0;
      return [...w.map(x=>factor*x),...(n===2 ? [q[3]-p[3]] : [])];
    },
    exp:(p,v)=>advance(p,v,1).position,
    carry:(p,q,v,f,t)=>advance(p,v,t,f,q)
  };
}

// H³ and H² × R. The auxiliary frame is transported radially from the
// hyperboloid origin. Use the Poincare ball to avoid subtracting the large
// terms of a Lorentz inner product near the chart boundary.
function hyperbolic(n,R) {
  const base=p=>[p[0],p[1],n===3 ? p[2] : 0];
  const ball=p=>scale(base(p),1/(1+p[n]));
  const pack=(b,h)=>[...b.slice(0,n),Math.hypot(1,...b),...(n===2 ? [h] : [])];
  return {
    log(p,q) {
      const r=norm(sub(ball(p),ball(q)))*Math.sqrt((1+p[n])*(1+q[n]))/2;
      const d=2*Math.asinh(r);
      const v=add(sub(base(q),base(p)),scale(base(p),(p[n]-q[n]-2*r*r)/(1+p[n])));
      const w=scale(unit(v),d*R);
      if(n===2) w[2]=q[3]-p[3];
      return w;
    },
    exp(p,v) {
      const u=unit(base(v)),d=norm(base(v))/R;
      const b=add(scale(base(p),Math.cosh(d)+Math.sinh(d)*dot(base(p),u)/(1+p[n])),scale(u,Math.sinh(d)));
      return pack(b,p[3]+v[2]);
    },
    carry(p,q,v,frame,t) {
      const d=norm(base(v))/R;
      const a=d ? Math.sinh((1-t)*d)/Math.sinh(d) : 1-t;
      const b=d ? Math.sinh(t*d)/Math.sinh(d) : t;
      const position=pack(add(scale(base(p),a),scale(base(q),b)),p[3]+t*v[2]);
      // In radial frames transport is the rotation of the triangle
      // origin → p → position → origin. Its quaternion is proportional
      // to (1 - x·y, y×x) in ball coordinates.
      const x=ball(p),y=ball(position),axis=cross(y,x);
      const angle=2*Math.atan2(norm(axis),1-dot(x,y));
      return {position,frame:frame.map(e=>rotate(e,unit(axis),angle))};
    }
  };
}

// Nil and the SL₂ cover use a horizontal orthonormal pair and a vertical
// axis. Their horizontal bracket has vertical coefficient b = 1/S and
// -1/R, respectively. Follow the projected velocity's azimuth φ. In this
// rotating frame the connection along the geodesic is (b/2) v × ·, so
// parallel transport is one constant-axis rotation followed by Rz(φ).
function bundle(log,exp,b,azimuth) {
  return {log,exp,carry(p,q,v,frame,t) {
    const position=exp(p,scale(v,t)),angle=azimuth(p,position,v[2]*t);
    const axis=unit(v),twist=-b*norm(v)*t/2;
    return {position,frame:frame.map(e=>rotate(rotate(e,axis,twist),Z,angle))};
  }};
}
const nil=bundle((p,q)=>{
  const v=logFrom(p,q);
  if(!v) throw Error('These points in Nil have several shortest paths. Move one slightly sideways.');
  return v;
},(p,v)=>endpoint(p,v,1),1/S,(_,__,w)=>w/S);
const cover=bundle(logAt,expAt,-1/bundleR,(p,q,w)=>q[2]-p[2]-2*w/bundleR);

const sol={
  log(p,q) {
    const v=inverse(relative(p,q));
    if(!v) throw Error('A side is outside the Sol solver’s range. Choose closer points.');
    return scale(v,solR);
  },
  exp(p,v) {
    const u=scale(v,1/solR);
    return absolute(p,shoot(...u,steps(u)));
  },
  carry(p,q,v,frame,t) {
    const u=scale(v,t/solR),result=frame.map(e=>[...e]);
    const position=absolute(p,shoot(...u,steps(u),result));
    return {position,frame:result};
  }
};

export function adapter(model) {
  switch(model.id) {
    case 'euclidean-v1': return flat;
    case 'spherical-v1': return spherical(3,model.R);
    case 'hyperbolic-v1': return hyperbolic(3,model.R);
    case 'sphere-line-v1': return spherical(2,model.R);
    case 'hyperbolic-plane-line-v1': return hyperbolic(2,model.R);
    case 'nil-v1': return nil;
    case 'sol-v1': return sol;
    case 'sl2-cover-v1': return cover;
    default: throw Error('Parallel transport is unavailable in this geometry.');
  }
}

// Keep the triad at every vertex, then integrate only the requested
// fraction of the current side. At a corner the tangent changes instantly,
// but the transported arrow has no such jump.
export function triangle({model},points) {
  const g=adapter(model);
  if(points.length!==3 || !points.every(p=>model.pointValid(p)))
    throw Error('Choose three points within this geometry.');
  const legs=points.map((p,i)=>{
    const q=points[(i+1)%3];
    if(model.samePoint(p,q)) throw Error('Choose three distinct locations.');
    const v=g.log(p,q),length=norm(v);
    if(!(length>1e-8 && Number.isFinite(length))) throw Error('Choose points farther apart.');
    return {p,q,v,length};
  });
  const lengths=legs.map(e=>e.length),length=lengths.reduce((a,b)=>a+b,0);
  const along=unit(legs[0].v),toward=unit(g.log(points[0],points[2]));
  let normal=cross(along,toward);
  if(norm(normal)<1e-9) normal=cross(along,Math.abs(along[2])<.9 ? Z : X);
  normal=unit(normal);
  const original=[along,cross(normal,along),normal];
  let final=original,distance=0;
  for(const leg of legs) {
    leg.start=distance;
    leg.frame=final;
    distance+=leg.length;
    final=g.carry(leg.p,leg.q,leg.v,final,1).frame;
  }
  // Recover the full holonomy from a triad. An individual arrow on the
  // rotation axis could come back unchanged even for nonzero holonomy.
  const [a,b,c]=final.map(v=>original.map(e=>dot(e,v)));
  const skew=[b[2]-c[1],c[0]-a[2],a[1]-b[0]];
  const angle=Math.atan2(norm(skew),a[0]+b[1]+c[2]-1);
  function deflection(i=0) {
    return Math.atan2(norm(cross(original[i],final[i])),dot(original[i],final[i]));
  }
  function sample(t) {
    const s=clamp(t,0,1)*length;
    const leg=legs.find(l=>s<l.start+l.length) ?? legs[2];
    let position,frame;
    if(s>=length) {position=points[0];frame=final;}
    else if(s<=leg.start) {position=leg.p;frame=leg.frame;}
    else ({position,frame}=g.carry(leg.p,leg.q,leg.v,leg.frame,(s-leg.start)/leg.length));
    return {position,arrow:(size,index=0)=>g.exp(position,scale(unit(frame[index]),size))};
  }
  return {length,lengths,angle,deflection,sample};
}
