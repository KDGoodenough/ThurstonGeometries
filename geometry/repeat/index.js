import {spherical} from '../curved/model.js';
import {frame} from '../euclidean/model.js';
import {side} from '../volume/flat.js';
import {sphereFrame} from '../volume/quadric.js';
import {SIDE,product} from '../product/model.js';
import {hyperbolicRepeat} from './hyperbolic.js';

// Each rule returns all distinct orbit positions within its rendering
// range, including the source if in range. The UI stores only the source.
// Preparing once per camera change keeps per-point work small.
const flatReach=side*3.25;
export const flatRepeat={
  explanation:'Each cube uses the same axes. A copy moves by a whole number of 6-unit steps along each axis.',
  reach:flatReach,
  isSource:(p,q)=>p.every((v,i)=>v===q[i]),
  prepare(eye,depth=1,view) {
    const reach=flatReach*depth,n=Math.floor(reach/side+.5);
    const basis=view && frame(view.pose);
    const sx=view && (view.lens.cx+20)/view.lens.f,sy=view && (view.lens.cy+20)/view.lens.f;
    return p=>{
      const center=p.map((v,i)=>Math.round((eye[i]-v)/side));
      const result=[];
      for(let i=-n;i<=n;i++) {
        const x=p[0]+(center[0]+i)*side;
        const x2=(x-eye[0])**2;
        for(let j=-n;j<=n;j++) {
          const y=p[1]+(center[1]+j)*side;
          const xy2=x2+(y-eye[1])**2;
          if(xy2>reach**2) continue;
          for(let k=-n;k<=n;k++) {
            const z=p[2]+(center[2]+k)*side;
            if(xy2+(z-eye[2])**2>reach**2) continue;
            if(basis) {
              const [u,v,w]=basis.local([x-eye[0],y-eye[1],z-eye[2]]);
              if(w<=0 || Math.abs(u)>sx*w || Math.abs(v)>sy*w) continue;
            }
            result.push([x,y,z]);
          }
        }
      }
      return result;
    };
  }
};

// Left multiplication of w + xi + yj + zk by ±1, ±i, ±j, ±k. It permutes
// the eight signed coordinate axes, which are the centers of the S³ cells.
const inFrame=(position,out=false)=>sphereFrame({position,frame:[]},out).position;
export function sphericalOrbit(p) {
  const [x,y,z,w]=inFrame(p);
  const half=[[x,y,z,w],[w,-z,y,-x],[z,w,-x,-y],[-y,x,w,-z]];
  return half.flatMap(q=>[inFrame(q,true),inFrame(q.map(x=>-x),true)]);
}
export const sphericalRepeat={
  explanation:'The eight spherical cubes are related by rotations of the 3-sphere. Each point has seven copies. The long path to a dot lines up with a shorter path to its opposite copy, so Repeat shows the shorter path.',
  reach:Infinity,shortOnly:true,
  tip:'Seven copies per point · Look around to find them',
  isSource:(p,q)=>p.every((v,i)=>Math.abs(v-q[i])<1e-9),
  // S³ already fits into its full diameter at the standard setting.
  // Let the fade distance tend smoothly to infinity there.
  range:(depth=1)=>depth<1 ? .24*Math.PI*spherical.R/(1-depth) : Infinity,
  prepare(eye,depth=1) {
    const reach=this.range(depth);
    if(reach>=Math.PI*spherical.R) return sphericalOrbit;
    const cutoff=Math.cos(reach/spherical.R);
    return p=>sphericalOrbit(p).filter(q=>spherical.inner(eye,q)>=cutoff);
  }
};

// Even permutations of the three coordinates, plus odd permutations
// followed by a sign reversal. These six rotations move a chosen cube
// face to each of the six faces exactly once. Height translates separately.
const prismReach=SIDE*3.25;
export const prismRepeat={
  explanation:'Six rotations move a spherical square to each square in its layer. Equal steps in height carry the pattern to the other layers.',
  reach:prismReach,
  isSource:product.samePoint,
  prepare(eye,depth=1) {
    const reach=prismReach*depth,n=Math.floor(reach/SIDE+.5);
    return p=>{
      const [x,y,z,h]=p;
      const bases=[[x,y,z],[y,z,x],[z,x,y],[-y,-x,-z],[-x,-z,-y],[-z,-y,-x]];
      const result=[],level=Math.round((eye[3]-h)/SIDE);
      for(const [i,base] of bases.entries()) {
        if(bases.slice(0,i).some(b=>b.every((v,n)=>Math.abs(v-base[n])<1e-9))) continue;
        const arc=product.R*Math.acos(Math.max(-1,Math.min(1,base[0]*eye[0]+base[1]*eye[1]+base[2]*eye[2])));
        for(let k=-n;k<=n;k++) {
          const height=h+(level+k)*SIDE;
          if(arc**2+(height-eye[3])**2<=reach**2) result.push([...base,height]);
        }
      }
      return result;
    };
  }
};
export {hyperbolicRepeat};
