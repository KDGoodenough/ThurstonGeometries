import {productView} from '../product/view.js';
import {deepHorizon} from '../depth.js';
import {add,scale} from '../../core/vector.js';
import {needsSplit} from '../../render/curve.js';
import {paintCompass} from '../../render/compass.js';
import {finishBackground} from '../../render/film.js';
import {model,R,inner,axes} from './model.js';
import {vertices,side,radius,fold,act,patch,key,edge,hit,repeat,distantColumns} from './tiling.js';

const maxRange=4.4;
let mesh;

// Bisect a side on the hyperboloid exactly. Adjacent pentagons share
// these samples, and every height uses the same horizontal logarithms.
const maxSplits=10;
const factors=Array.from({length:maxSplits+1},(_,n)=>.5/Math.cosh(side/(2**(n+1)*R)));
const midpoint=(a,b,n=0)=>scale(add(a,b),factors[n]);

// A folded observer and a point of their view can each lie a circumradius
// from their cell center. Build the covering patch once and reuse it.
function buildMesh() {
  const posts=new Map(),arcs=new Map();
  for(const {steps} of patch([0,0,1],maxRange+2*radius)) {
    const ring=vertices.map(v=>act(v,steps));
    for(let i=0;i<5;i++) {
      const a=ring[i],b=ring[(i+1)%5];
      posts.set(key(a),a);
      const mid=midpoint(a,b);
      if(arcs.has(key(mid))) continue;
      arcs.set(key(mid),{a,b,mid});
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
  function post([x,y],detail,limit=reach) {
    const h=[x,y],d2=x*x+y*y;
    if(d2>=limit*limit) return;
    const span=Math.sqrt(limit*limit-d2);
    const start=Math.max(-layers,Math.ceil((-span-base)/side-.5));
    const end=Math.min(layers,Math.floor((span-base)/side));
    for(let i=start;i<=end;i++) {
      const dz=base+i*side;
      const alpha=fade(d2,dz+side/2,limit)*(detail ? .27 : .95);
      if(alpha>.012) wire.edge(local(h,dz),local(h,dz+side),alpha,detail,false);
      if(!detail) {
        const opacity=fade(d2,dz,limit);
        if(opacity>.09) wire.node(local(h,dz),opacity);
      }
    }
  }
  // The lens can make a short arc look very curved, particularly when
  // looking down a stack. Keep the midpoint within a fraction of a pixel
  // of the displayed chord. Vertical edges project to straight lines.
  const {lens}=wire,tolerance=lens ? Math.min(.00024,.25/lens.f) : .00024;
  // A geometry-only consumer still receives all edges. Keep far-off-axis
  // chords coarse in that case to avoid refining at infinity.
  const sx=lens ? lens.cx/lens.f : 8,sy=lens ? lens.cy/lens.f : 8;
  const mx=Math.hypot(sx,1),my=Math.hypot(sy,1);
  const height=view.local(0,0,1);
  const at=(p,h)=>[p[0]+height[0]*h,p[1]+height[1]*h,p[2]+height[2]*h];
  function child(a,b,n) {
    const mid=midpoint(a,b,n);
    return {a,b,mid,v:local(log(mid),0)};
  }
  function segment(curve,a,b,dz,alpha,detail,n,force=false) {
    const m=at(curve.v,dz);
    // The H² logarithm contracts distances, so this ball contains
    // the whole subarc, even if both endpoints lie off screen.
    const r=side/(2<<n);
    if(m[2]<-r || Math.abs(m[0])>sx*m[2]+r*mx || Math.abs(m[1])>sy*m[2]+r*my) {
      if(!lens) wire.edge(a,b,alpha,detail,false);
      return;
    }
    const crosses=a[2]<=.0001 || b[2]<=.0001 || m[2]<=.0001;
    if(n===maxSplits || (!force && !crosses && !needsSplit(a,m,b,tolerance))) {
      wire.edge(a,b,alpha,detail,false);
      return;
    }
    curve.left??=child(curve.a,curve.mid,n+1);
    curve.right??=child(curve.mid,curve.b,n+1);
    segment(curve.left,a,m,dz,alpha,detail,n+1);
    segment(curve.right,m,b,dz,alpha,detail,n+1);
  }
  function levels(a,mid,b,subdivide,limit=reach) {
    const h=log(mid),d2=h[0]*h[0]+h[1]*h[1];
    if(d2>=limit*limit) return;
    if(subdivide) post(h,true);
    const span=Math.sqrt(limit*limit-d2),step=subdivide ? .5 : 1;
    const start=Math.max(-layers,Math.ceil((-span-base)/(step*side))*step);
    const end=Math.min(layers,Math.floor((span-base)/(step*side))*step);
    if(start>end) return;
    const u=local(log(a),0),v=local(log(b),0);
    const curve={a,b,mid,v:local(h,0)};
    for(let i=start;i<=end;i+=step) {
      const dz=base+i*side,detail=!Number.isInteger(i);
      const alpha=fade(d2,dz,limit)*(detail ? .27 : .95);
      // Retain the exact junction with each additional vertical post.
      if(alpha>.012) segment(curve,at(u,dz),at(v,dz),dz,alpha,detail,0,subdivide);
    }
  }
  for(const p of mesh.posts) if(-inner(eye,p)<postLimit) post(log(p),false);
  for(const {a,mid,b} of mesh.arcs) {
    const ch=-inner(eye,mid);
    if(ch>arcLimit || (depth>2 && ch>postLimit)) continue;
    levels(a,mid,b,details && ch<=Math.cosh(3.1));
  }
  if(depth<=2) return;
  // Distant cells use the same error bound. Draw each shared post or
  // edge only once, even when it belongs to several sampled columns.
  const posts=new Set(),edges=new Set();
  // Bound the unrolled horizontal field by the full rotated viewport.
  const roll=pose.roll??0;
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
      const mid=midpoint(a,b);
      if(-inner(eye,mid)<=postLimit || edges.has(key(mid))) continue;
      edges.add(key(mid));
      levels(a,mid,b,false,limit*R);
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
  movement:'You can cross as many pentagons as you like. The layers stay aligned at every height.',
  coordinates:'Move X along the base line, then Y perpendicularly within the plane. Z is independent height. Enter a point within 100 horizontal units of the local origin.'
};
