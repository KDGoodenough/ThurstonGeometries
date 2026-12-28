import {productView} from '../product/view.js';
import {deepHorizon} from '../depth.js';
import {add,scale} from '../../core/vector.js';
import {paintCompass} from '../../render/compass.js';
import {finishBackground} from '../../render/film.js';
import {model,R,inner,axes} from './model.js';
import {vertices,side,radius,fold,act,patch,key,edge,hit,repeat,distantColumns} from './tiling.js';

const maxRange=4.4;
let mesh;

// A folded observer and a point of their view can each lie a circumradius
// from their cell center. Build the covering patch once and reuse it.
function buildMesh() {
  const posts=new Map(),arcs=new Map();
  for(const {steps} of patch([0,0,1],maxRange+2*radius)) {
    const ring=vertices.map(v=>act(v,steps));
    for(let i=0;i<5;i++) {
      const a=ring[i],b=ring[(i+1)%5];
      posts.set(key(a),a);
      const mid=scale(add(a,b),.5/Math.cosh(side/(2*R)));
      if(arcs.has(key(mid))) continue;
      const points=Array.from({length:9},(_,j)=>{
        const t=j/8,d=side/R;
        return scale(add(scale(a,Math.sinh((1-t)*d)),scale(b,Math.sinh(t*d))),1/Math.sinh(d));
      });
      arcs.set(key(mid),{mid,points});
    }
  }
  return {posts:[...posts.values()],arcs:[...arcs.values()]};
}

function draw(pose,wire,details,depth=1) {
  const reach=R*deepHorizon(depth,3.15,maxRange),layers=Math.floor(reach/side+1);
  const dense=Math.min(maxRange,reach/R);
  const postLimit=Math.cosh(dense),arcLimit=Math.cosh(dense+side/(2*R));
  mesh??=buildMesh();
  const steps=[],eye=fold(pose.position,steps);
  // Reflect both axes together. An odd reflection reverses handedness.
  const [right,north]=axes(pose).map(v=>act(v,steps));
  const c=Math.cos(pose.pitch),s=Math.sin(pose.pitch),z=pose.position[3];
  const base=Math.round(z/side)*side-z;
  function log(q) {
    const x=inner(q,right),y=inner(q,north),r=Math.hypot(x,y);
    const k=r ? R*Math.asinh(r)/r : R;
    return [k*x,k*y];
  }
  const view=productView(pose);
  const local=([x,y],dz)=>view.local(x,y,dz);
  const fade=(h2,dz,limit=reach)=>{
    const d2=h2+dz*dz;
    const thinning=limit===reach ? 1 : Math.min(1,Math.max(0,(limit-Math.sqrt(d2))/(.35*R)));
    return Math.max(0,1-d2/(reach*reach))**2*thinning;
  };
  function post([x,y],detail,limit) {
    const h=[x,y],d2=x*x+y*y;
    for(let i=-layers;i<=layers;i++) {
      const dz=base+i*side;
      const alpha=fade(d2,dz+side/2,limit)*(detail ? .27 : .95);
      if(alpha>.012) wire.edge(local(h,dz),local(h,dz+side),alpha,detail,false);
      if(!detail && fade(d2,dz,limit)>.09) wire.node(local(h,dz),fade(d2,dz,limit));
    }
  }
  for(const p of mesh.posts) if(-inner(eye,p)<postLimit) post(log(p),false);
  for(const {mid,points} of mesh.arcs) {
    const ch=-inner(eye,mid);
    if(ch>arcLimit || (depth>2 && ch>postLimit)) continue;
    // At great distance the arc spans only a few pixels. Decimate
    // these samples and leave the subdivisions in the foreground.
    const far=ch>Math.cosh(3.1);
    const arc=(far ? [points[0],points[4],points[8]] : points).map(log);
    if(details && !far) post(arc[4],true);
    for(let j=1;j<arc.length;j++) {
      const a=arc[j-1],b=arc[j];
      const d2=((a[0]+b[0])**2+(a[1]+b[1])**2)/4;
      for(let i=-layers;i<=layers;i+=details && !far ? .5 : 1) {
        const dz=base+i*side,detail=!Number.isInteger(i);
        const alpha=fade(d2,dz)*(detail ? .27 : .95);
        if(alpha>.012) wire.edge(local(a,dz),local(b,dz),alpha,detail,false);
      }
    }
  }
  if(depth<=2) return;
  // Distant pentagons subtend only a few pixels. Use one segment per
  // side and draw each shared post or edge at most once.
  const posts=new Set(),edges=new Set();
  // Bound the unrolled horizontal field by the full rotated viewport.
  const {lens}=wire,roll=pose.roll??0;
  const extent=lens && (Math.abs(Math.cos(roll))*lens.cx+Math.abs(Math.sin(roll))*lens.cy)/lens.f;
  for(const {cell,limit} of distantColumns(eye,steps,maxRange,reach/R)) {
    if(-inner(eye,cell.p)<Math.cosh(maxRange-radius)) continue;
    if(lens) {
      // Horizontal logarithms shrink distances, so all five corners
      // lie within one circumradius of the projected center.
      const [x,y]=log(cell.p),margin=radius*R;
      const front=c*y+Math.abs(s)*(limit*R+side)+margin;
      if(front<=0 || Math.abs(x)>margin+front*extent) continue;
    }
    const ring=cell.ring??=vertices.map(v=>act(v,cell.steps));
    for(let i=0;i<5;i++) {
      const a=ring[i],b=ring[(i+1)%5],id=key(a);
      if(-inner(eye,a)>=postLimit && !posts.has(id)) {
        posts.add(id);
        post(log(a),false,limit*R);
      }
      const mid=scale(add(a,b),.5/Math.cosh(side/(2*R)));
      if(-inner(eye,mid)<=postLimit || edges.has(key(mid))) continue;
      edges.add(key(mid));
      const u=log(a),v=log(b),[x,y]=log(mid),d2=x*x+y*y;
      for(let j=-layers;j<=layers;j++) {
        const dz=base+j*side,alpha=.95*fade(d2,dz,limit*R);
        if(alpha>.012) wire.edge(local(u,dz),local(v,dz),alpha,false,false);
      }
    }
  }
}

export const h2r={
  model:{...model,corner:edge},symbol:'H² × ℝ',repeat,
  environment:{
    fitWidth:true,overlay:finishBackground,
    compass(ctx,pose) {paintCompass(ctx,model.chartAxes(pose));}
  },
  cells:{
    tint:'#82f2b2',name:'Pentagonal prisms',count:4,plural:'prisms',short:'4 prisms per edge',
    description:'Four right-angled pentagons meet at each corner of the hyperbolic plane. Stack identical layers vertically to form prisms. Four prisms meet at every edge.',
    edge,hit,draw
  },
  description:'Horizontal paths spread apart in the hyperbolic plane. Vertical lines stay the same distance apart at every height.',
  movement:'Q and E change only your height. For numerical accuracy, horizontal flight stops 100 units from the origin.',
  coordinates:'Move X along the base line, then Y perpendicularly within the plane. Z is independent height. The horizontal range is 100 units from the origin.'
};
