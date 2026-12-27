import {euclidean,frame} from '../euclidean/model.js';
import {nextLevel} from './boundaries.js';

export const side=6;
const offset=[-3,-3,0];
export const flatCells={
  tint:'#86bdff',name:'Euclidean cubes', count:4, plural:'cubes', short:'4 cubes per edge',
  description:'Four cubes meet at every edge. The cubes have side length 6. Travel in any direction to see the same pattern repeat.',
  edge:()=>({position:[-3,3,3],heading:Math.PI/4,pitch:-Math.PI/2}),
  hit(pose,ray) {
    const v=frame(pose).world(ray);
    const distance=Math.min(...v.map((d,i)=>nextLevel(pose.position[i],d,side,offset[i])));
    return euclidean.pointAt(pose,ray,distance);
  },
  draw(pose,wire,details,depth=1) {
    const basis=frame(pose);
    const anchor=pose.position.map((x,i)=>offset[i]+side*Math.round((x-offset[i])/side)-x);
    const radius=side*5.25*depth,n=Math.floor(radius/side+1);
    // Endpoints lie on a cubic lattice. Reject whole columns before
    // constructing camera vectors, then test individual edge midpoints.
    const max2=(radius+side/2)**2;
    for(let i=-n;i<=n;i++) for(let j=-n;j<=n;j++) {
      const x=anchor[0]+i*side,y=anchor[1]+j*side;
      const xy=x*x+y*y;
      if(xy>max2) continue;
      for(let l=-n;l<=n;l++) {
        const z=anchor[2]+l*side,r2=xy+z*z;
        if(r2>max2) continue;
        const a=[x,y,z];
        const start=basis.local(a);
        if(start[2]<-side) continue;
        for(let axis=0;axis<3;axis++) {
          const d=Math.sqrt(Math.max(0,r2+a[axis]*side+side*side/4));
          if(d>radius) continue;
          const alpha=.96*(1-(d/radius)**1.4)**2;
          const b=[...a];
          b[axis]+=side;
          if(alpha>.012) wire.edge(start,basis.local(b),alpha,false);
          if(details && d<2.6*side) {
            for(const j of [1,2]) {
              const other=(axis+j)%3;
              const p=[...a],q=[...b];
              p[other]+=side/2;
              q[other]+=side/2;
              const d1=Math.hypot(...p.map((x,n)=>x+(axis===n?side/2:0)));
              if(d1<side*2.1) wire.edge(basis.local(p),basis.local(q),.24*(1-(d1/(side*2.1))**2),true);
            }
          }
        }
      }
    }
  }
};
