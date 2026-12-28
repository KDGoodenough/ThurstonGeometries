import {deepHorizon,lieDepth} from '../depth.js';
import {frame} from '../euclidean/model.js';
import {S,model,endpoint,logarithm} from './model.js';

// Lattice elements [iS,jS,kS] act by left multiplication. Composition
// adds i*j' to the third index, so every product stays in the lattice.
// The base box is [-S/2,S/2) × [0,S) × [0,S). In column i its horizontal
// boundaries become z - i*y = kS. Two different seams on the common
// side wall are real edges of the two neighboring cells.
export function translate([x,y,z],i,j,k) {
  return [x+i*S,y+j*S,z+k*S+i*y];
}
export function reduce(p) {
  const i=Math.round(p[0]/S);
  return translate(p,-i,-Math.floor(p[1]/S),-Math.floor((p[2]-i*p[1])/S));
}

// Thin the outer shell using fixed world columns. Whole layers stay
// together as the observer crosses a face. Keep every nearby copy.
export function columnLimit(i,j,full,radius) {
  if(radius<=full || ((i|j)&1)===0) return radius;
  return Math.min(radius,full+((i-j)&1 ? .35 : 1));
}

// In units of S, excess rise is w plus the swept area of a circular
// arc with horizontal length u. Its area is at most u²/(2π), attained
// on a semicircle. Substitute u² <= r²-w² and complete the square.
export const maxRise=r=>(r*r+Math.PI**2)/(2*Math.PI);

const reach=2.85*S,weights=new WeakMap();
export const repeat={
  reach,isSource:model.samePoint,
  explanation:'Each cell gets a copy. Move one cell along X and the Z coordinate shifts by Y. The order of X and Y steps changes the final height.',
  range:depth=>deepHorizon(depth,reach,4.35*S,lieDepth),
  detailOpacity:p=>weights.get(p)??1,
  prepare([x,y,z],depth=1,view) {
    const local=view && frame(view.pose).local;
    const reach=this.range(depth),n=Math.floor(reach/S+.5);
    return p=>{
      const result=[];
      const i0=Math.round((x-p[0])/S),j0=Math.round((y-p[1])/S);
      for(let i=i0-n;i<=i0+n;i++) for(let j=j0-n;j<=j0+n;j++) {
        const a=p[0]+S*i,b=p[1]+S*j;
        const dx=a-x,dy=b-y;
        const limit=depth<=2 ? reach : S*columnLimit(Math.round(a/S),Math.floor(b/S),4.35,reach/S);
        if(dx*dx+dy*dy>limit*limit) continue;
        const excess=p[2]+i*p[1]-z-(a+x)*dy/(2*S);
        // For a path of length L, excess rise is bounded by the vertical
        // travel plus horizontal swept area/S, at most L + L²/(4S).
        const bound=depth<=2 ? reach+reach*reach/(4*S) : S*maxRise(limit/S);
        for(let k=Math.ceil((-bound-excess)/S);k<=(bound-excess)/S;k++) {
          const v=logarithm(dx,dy,excess+k*S);
          if(!v) continue;
          const d2=v[0]**2+v[1]**2+v[2]**2;
          if(d2>limit**2) continue;
          if(local) {
            const [u,vv,w]=local(v),{cx,cy,f}=view.lens;
            if(w<=0 || Math.abs(u)*f>w*(cx+20) || Math.abs(vv)*f>w*(cy+20)) continue;
          }
          const q=translate(p,i,j,k);
          if(depth>2 && d2>(4.35*S)**2) {
            const d=Math.sqrt(d2);
            const fade=limit<reach ? Math.min(1,(limit-d)/(.35*S)) : 1;
            weights.set(q,fade*(4.35*S/d)**1.5);
          }
          result.push(q);
        }
      }
      return result;
    };
  }
};

function zero(f,a,b) {
  const positive=f(a)>0;
  for(let n=0;n<45;n++) {
    const m=(a+b)/2;
    if((f(m)>0)===positive) a=m; else b=m;
  }
  return (a+b)/2;
}
function split(times,f) {
  const cuts=[times[0]];
  for(let i=1;i<times.length;i++) {
    const a=times[i-1],b=times[i];
    if(f(a)*f(b)<0) cuts.push(zero(f,a,b));
    cuts.push(b);
  }
  return cuts;
}

// Scan monotone pieces, including a contact at a turning point. A ray
// starting on a wall must travel to the next wall, even when tangent.
function firstLevel(times,f) {
  for(let i=1;i<times.length;i++) {
    const a=times[i-1],b=times[i],start=f(a),end=f(b);
    const sign=Math.sign(end-start);
    if(!sign) continue;
    const target=sign*S*(Math.floor(sign*start/S+1e-12)+1);
    if(Math.abs(end-target)<1e-11) return b;
    if(sign*(end-target)>0) return zero(t=>f(t)-target,a,b);
  }
  return Infinity;
}

export function hit(pose,ray) {
  const velocity=frame(pose).world(ray),[u,v,w]=velocity;
  const start=reduce(pose.position);
  const position=t=>endpoint(start,velocity,t);
  const vx=t=>u*Math.cos(w*t/S)-v*Math.sin(w*t/S);
  const vy=t=>v*Math.cos(w*t/S)+u*Math.sin(w*t/S);

  // The straight chord within one box is at most sqrt(1+1+1.5²)*S.
  // Hence a still-minimizing geodesic must leave by 2.1*S. In that time
  // the horizontal velocity turns through less than π, with at most one
  // zero per component.
  const times=[0,2.1*S];
  const xTurns=split(times,vx);
  let t=Math.min(firstLevel(xTurns,t=>position(t)[0]+S/2),
                 firstLevel(split(times,vy),t=>position(t)[1]));

  // At a shared X wall follow the outgoing column. For a ray entirely
  // in the wall both sets of seams are visible.
  const onWall=Math.abs(Math.abs(start[0])-S/2)<1e-10;
  const side=Math.sign(start[0]);
  const outgoing=Math.abs(u)>1e-12?Math.sign(u):Math.sign(-w*v);
  const columns=!onWall ? [0] : outgoing===0 ? [0,side] : [outgoing===side?side:0];
  for(const i of columns) {
    // For h=z-i*y, h'=w+(x/S-i)y', h''=x'(y'+w(x/S-i))/S.
    // The parenthesis is monotone wherever x' keeps its sign. Splitting
    // twice finds even briefly crossed caps without a sampling step.
    const offset=t=>position(t)[0]/S-i;
    const extrema=split(xTurns,t=>vy(t)+w*offset(t));
    const turns=split(extrema,t=>w+offset(t)*vy(t));
    t=Math.min(t,firstLevel(turns,t=>{
      const [,y,z]=position(t);
      return z-i*y;
    }));
  }
  return Number.isFinite(t) ? endpoint(pose.position,velocity,t) : null;
}
