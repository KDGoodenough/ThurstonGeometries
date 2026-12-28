import {deepHorizon,lieDepth} from '../depth.js';
import {frame} from '../euclidean/model.js';
import {S,model,logarithm} from './model.js';
import {reduce,hit,maxRise,columnLimit} from './lattice.js';

// [a,b,c] offsets in a cell's own coordinates, in units of S. Include
// both slopes on the shared X wall. The other edges are shared exactly.
const edges=[
  [[0,0,0],[1,0,0]],[[0,0,0],[0,0,1]],
  [[0,0,0],[0,1,0]],[[0,0,0],[0,1,-1]]
];
const fine=[
  [[.5,0,0],[.5,0,1]],[[0,0,.5],[1,0,.5]],
  [[0,.5,0],[0,.5,1]],[[0,0,.5],[0,1,.5]],
  [[0,.5,0],[1,.5,0]],[[.5,0,0],[.5,1,0]]
];

function draw(pose,wire,details,depth=1) {
  const reach=deepHorizon(depth,3.55,4.65,lieDepth/S);
  const n=Math.ceil(reach+1),limitXY=(reach+1)*S;
  // A path of length rS has excess rise at most (r+r²/4)S.
  // Allow for a further shift of the edge midpoint from its corner.
  const excess=reach+reach*reach/4;
  const levels=Math.ceil(excess+(reach+1)/2+1);
  const [x,y,z]=reduce(pose.position);
  const x0=Math.round(pose.position[0]/S),y0=Math.floor(pose.position[1]/S);
  const {local}=frame(pose);
  const reach2=(reach*S)**2;
  const project=(x,y,z)=>{
    const v=logarithm(x,y,z);
    // Edges are culled by midpoint. Keep the two endpoints inside
    // the extended radius too, even on steeply sloping seams.
    if(!v || (depth>2 && v[0]**2+v[1]**2+v[2]**2>reach2)) return null;
    return local(v);
  };
  // Sample the actual boundary before projection. Work with the rise
  // over the chord here, which stays affine on each axis-aligned edge.
  function path([ax,ay,az],[bx,by,bz],detail,radius,rise) {
    const dx=bx-ax,dy=by-ay,dz=bz-az;
    const r2=(ax+dx/2)**2+(ay+dy/2)**2;
    const limit=detail ? 2.05*S : radius*S;
    if(r2>=limit*limit || Math.abs(az+dz/2)>rise*S) return;
    const mid=logarithm(ax+dx/2,ay+dy/2,az+dz/2);
    if(!mid) return;
    const d2=(mid[0]**2+mid[1]**2+mid[2]**2)/(limit*limit);
    if(d2>=1) return;
    const fade=detail || radius===reach ? 1 : Math.min(1,(1-Math.sqrt(d2))*radius/.6);
    const opacity=(detail ? .24 : .93)*fade*(1-d2*(detail ? 1 : (radius/reach)**2))**2;
    if(opacity<.012) return;
    // At great distance halve the tessellation rate. Keep a tighter
    // sampling close to the axis, where images turn especially quickly.
    const steps=depth>2 && r2>(4*S)**2 ? 2 : detail || r2>(3*S)**2 ? 4 : d2<.24 ? 10 : 6;
    let last=project(ax,ay,az);
    if(last && !detail) wire.node(last,opacity);
    for(let n=1;n<=steps;n++) {
      const t=n/steps;
      const next=n===steps/2 ? local(mid) : project(ax+t*dx,ay+t*dy,az+t*dz);
      if(last && next && (depth<=2 || last[2]>0 || next[2]>0)) wire.edge(last,next,opacity,detail,false);
      last=next;
    }
    if(last && !detail) wire.node(last,opacity);
  }

  for(let i=-n;i<=n+1;i++) for(let j=-n;j<=n+1;j++) {
    const dx=S*(i-.5)-x,dy=S*j-y;
    if(dx*dx+dy*dy>limitXY**2) continue;
    const radius=columnLimit(x0+i,y0+j,4.65,reach);
    if(dx*dx+dy*dy>((radius+1)*S)**2) continue;
    const rise=depth<=2 ? excess : maxRise(radius);
    const span=depth<=2 ? levels : Math.ceil(rise+(radius+1)/2+1);
    const center=z+(x+dx/2)*dy/S;
    const nearest=Math.round(center/S);
    for(let k=nearest-span;k<=nearest+span;k++) {
      const dz=k*S-center;
      const relative=([a,b,c])=>[dx+S*a,dy+S*b,
        dz+S*(c+(1-a)*b/2)+(dx*b-dy*a)/2];
      for(const [a,b] of edges) path(relative(a),relative(b),false,radius,rise);
      if(details && dx*dx+dy*dy<(3*S)**2 && Math.abs(dz)<4*S) {
        for(const [a,b] of fine) path(relative(a),relative(b),true,radius,rise);
      }
    }
  }
}

export const cells={
  tint:'#ffa481',name:'Heisenberg lattice',count:4,plural:'cells',
  short:'4 cells per vertical edge',
  description:'The walls form columns. Caps from neighboring columns leave two sloping seams on their shared wall. Four cells meet at each vertical edge. Press C to look along one.',
  edge:model.corner,hit,draw
};
