import {frame} from '../euclidean/model.js';
import {side} from '../volume/flat.js';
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
