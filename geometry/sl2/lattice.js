import {pentagon} from '../patterns.js';
import {deepHorizon,lieDepth} from '../depth.js';
import {groupColumns,sampleColumns,viewTest,fadeCopy,detailOpacity} from '../h2r/sampling.js';
import {PERIOD,R,translate,relative,logOrigin,slModel,frame} from './model.js';

// Lift a regular right-angled pentagon reflection tiling through the
// tangent-direction bundle. Lifts of the same disk map differ by 2π.
// A vertical period dividing 2π thus gives a well-defined stack.
export {PERIOD};
const step=2*Math.PI/5;
const d=Math.tanh(pentagon.inradius);
const radius=Math.tanh(pentagon.radius/2);
const identity={center:[0,0,0],sign:1,label:0};
const n5=[0,1,2,3,4];
const normals=n5.map(i=>[Math.cos(step*i),Math.sin(step*i)]);
export const mirrors=normals.map(([x,y],i)=>({center:[d*x,d*y,Math.PI+2*i*step],sign:-1,label:1<<i}));

// Frame = lifted disk translation, angle of derivative, orientation sign.
// On a reversing map both the base tangent and fibre angle are reflected.
export function apply({center,sign,offset=0},[x,y,t]) {
  const a=Math.cos(center[2]),b=Math.sin(center[2]);
  return translate(center,a*x-sign*b*y,b*x+sign*a*y,center[2]+offset+sign*t);
}
export function inverse({center,sign,offset=0},p) {
  const [x,y,t]=relative(center,p);
  const a=Math.cos(center[2]),b=Math.sin(center[2]);
  return [a*x+b*y,sign*(a*y-b*x),sign*(t-offset)];
}
const compose=(a,b)=>({center:apply(a,b.center),sign:a.sign*b.sign,label:a.label^b.label});
const mod=t=>t-PERIOD*Math.round(t/PERIOD);
const key=([x,y])=>Math.round(x*1e8)+','+Math.round(y*1e8);
const violation=([x,y],[a,b])=>2*(a*x+b*y)-d*(1+x*x+y*y);

export function fold(p) {
  let world=identity;
  for(let i=0;i<80;i++) {
    const j=normals.findIndex(n=>violation(p,n)>1e-11);
    if(j<0) break;
    p=apply(mirrors[j],p);
    world=compose(world,mirrors[j]);
  }
  const t=mod(p[2]);
  return {point:[p[0],p[1],t],world:{...world,offset:world.sign*(p[2]-t)}};
}

// The folded eye and a source are each <0.85 from their cell center.
// Center cutoff 4.5 covers every cell contributing inside 2.75.
export function patch(max=4.5) {
  const queue=[identity],seen=new Set([key(identity.center)]);
  const limit=Math.tanh(max/2)**2;
  for(let i=0;i<queue.length;i++) for(const mirror of mirrors) {
    const other=compose(queue[i],mirror),[x,y,t]=other.center;
    if(x*x+y*y>limit) continue;
    const id=key(other.center);
    if(seen.has(id)) continue;
    other.center[2]=t-2*Math.PI*Math.round(t/(2*Math.PI));
    seen.add(id);queue.push(other);
  }
  return queue;
}
const entries=patch(),extended=3.65;
let farther;
function cells(depth) {
  if(depth<=1) return entries;
  return farther??=patch(extended+1.75);
}
let groups;
function distantColumns(point,world,full,radius) {
  groups??=groupColumns(patch(lieDepth/R+1.75));
  const [u,v]=point,h=(1-u*u-v*v)/2;
  return sampleColumns(groups,world.label,full,radius,({center:[x,y]},ch)=>
    (x-u)**2+(y-v)**2<=(ch-1)*h*(1-x*x-y*y));
}

// The disk radial direction is orthogonal to the fibre and azimuth.
// On that remaining plane |dt| <= sqrt(2) times speed. Thus, for base
// distance r and relative turn t, distance² >= r² + t²/2.
function turnLimit(r2,radius) {
  const horizontal=2*Math.atanh(Math.sqrt(r2));
  return Math.sqrt(2*Math.max(0,radius*radius-horizontal*horizontal));
}

const same=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2])<1e-8;
const reach=2.75*R;
export const repeat={
  reach,isSource:same,
  explanation:'Each cell carries the directions of its hyperbolic pentagon with it. Four vertical steps add one full turn. That turn leads to a different point in this covering space.',
  range:depth=>deepHorizon(depth,reach,extended*R,lieDepth),
  detailOpacity,
  prepare(eye,depth=1,view) {
    const reach=this.range(depth);
    const cutoff=Math.tanh(reach/(2*R))**2;
    const layers=Math.floor(Math.SQRT2*reach/(R*PERIOD)+.5);
    const {point,world}=fold(eye);
    const visible=view && viewTest(view);
    const localRay=visible && camera(view.pose,world,point);
    const frames=depth<=2 ? cells(depth).map(cell=>({cell,limit:reach/R})) :
      distantColumns(point,world,extended,reach/R);
    return source=>{
      const local=fold(source).point;
      const out=[],seen=new Set();
      for(const {cell,limit} of frames) {
        const [x,y,t]=apply(cell,local);
        const [u,v,w]=relative(point,[x,y,t]);
        if(u*u+v*v>cutoff) continue;
        // |dt| <= sqrt(2) times normalized path length in this chart.
        const first=mod(w);
        const turn=turnLimit(u*u+v*v,limit);
        for(let k=-layers;k<=layers;k++) {
          const height=first+k*PERIOD;
          if(Math.abs(height)>turn+1e-9) continue;
          const ray=logOrigin([u,v,height]),distance=Math.hypot(...ray);
          if(distance>limit*R+1e-9 || (visible && !visible(...localRay(ray)))) continue;
          const id=key([x,y])+','+Math.round(height*1e8);
          if(seen.has(id)) continue;
          seen.add(id);
          const p=apply(world,[x,y,t+Math.round((height-w)/PERIOD)*PERIOD]);
          out.push(fadeCopy(p,distance/R,limit,reach/R));
        }
      }
      return out;
    };
  }
};

// March in the outgoing prism, then refine the first crossing of a
// pentagon side or cap. Starting on a face skips the zero-length hit.
export function hit(pose,ray) {
  const p=t=>slModel.pointAt(pose,ray,t);
  const {world}=fold(p(1e-5));
  function inside(distance) {
    const q=inverse(world,p(distance));
    return Math.abs(q[2])<=PERIOD/2+1e-12 && normals.every(n=>violation(q,n)<=1e-12);
  }
  for(let end=.12;end<=4*R;end+=.12) {
    if(inside(end)) continue;
    let start=end-.12;
    for(let i=0;i<35;i++) {
      const t=(start+end)/2;
      if(inside(t)) start=t; else end=t;
    }
    return p((start+end)/2);
  }
  return null;
}

const corners=n5.map(i=>[radius*Math.cos(step*(i+.5)),radius*Math.sin(step*(i+.5)),PERIOD/2]);
function side(a,b) {
  // Interpolate on a disk geodesic, at constant fibre coordinate in
  // the seed chart. Neighboring columns can have staggered cap edges.
  const [x,y]=relative(a,b),r=Math.hypot(x,y);
  return Array.from({length:9},(_,i)=>{
    const s=Math.tanh(i*Math.atanh(r)/8)/r;
    const [u,v]=translate(a,x*s,y*s,0);
    return [u,v,a[2]];
  });
}
const arcs=n5.map(i=>side(corners[i],corners[(i+1)%5]));
const meshes=[];
function mesh(depth) {
  const index=Number(depth>1);
  if(meshes[index]) return meshes[index];
  const byCenter=cells(depth).map(cell=>({
    center:cell.center,lines:arcs.map(arc=>arc.map(p=>apply(cell,p)))
  }));
  const posts=new Map();
  for(const {lines} of byCenter) for(const [a,,,,b] of lines) {
    posts.set(key(a),{p:a,detail:false});
    posts.set(key(b),{p:b,detail:true});
  }
  return meshes[index]={posts,byCenter};
}

function camera(pose,world,point) {
  const {local}=frame(pose);
  const phi=pose.position[2]-world.offset-world.sign*point[2];
  const c=Math.cos(phi),s=Math.sin(phi),sign=world.sign;
  return ([x,y,z])=>local([c*x-sign*s*y,s*x+sign*c*y,sign*z]);
}

export function draw(pose,wire,details,depth=1) {
  const {point,world}=fold(pose.position);
  const local=camera(pose,world,point);
  const radius=deepHorizon(depth,2.55,3.35,lieDepth/R),max=radius*R;
  const maxAngle=Math.SQRT2*radius,maxDisk=Math.tanh(radius/2)**2;
  const steps=Math.ceil(maxAngle/.28),layers=Math.floor(maxAngle/PERIOD+.5);
  function project(p,limit=radius,q=relative(point,p)) {
    if(Math.abs(q[2])>maxAngle || q[0]*q[0]+q[1]*q[1]>maxDisk) return null;
    const [x,y,z]=logOrigin(q);
    const d=Math.hypot(x,y,z);
    if(d>=limit*R) return null;
    const v=local([x,y,z]);
    const falloff=limit===radius ? 1 : Math.min(1,(limit-d/R)/.4);
    return {v,alpha:falloff*(1-(d/max)**1.65)**1.6};
  }
  function line(a,b,detail) {
    if(a && b && (depth<=2 || a.v[2]>0 || b.v[2]>0)) wire.edge(a.v,b.v,(a.alpha+b.alpha)*(detail ? .14 : .43),detail,false);
  }
  const near=([x,y],r)=>{
    const u=x-point[0],v=y-point[1];
    return u*u+v*v<Math.sinh(r/2)**2*(1-x*x-y*y)*(1-point[0]**2-point[1]**2);
  };
  if(depth>2) {
    // At great depth the full eight-piece arcs cost more than the
    // foreground combined. Sample each nearby curve finely and keep
    // endpoints and midpoints as its angular size decreases.
    const posts=new Map();
    for(const {cell,limit} of distantColumns(point,world,3.35,radius)) {
      const stride=near(cell.center,1.5) ? 1 : near(cell.center,2.7) ? 2 : 4;
      for(const arc of arcs) {
        const mid=apply(cell,arc[4]);
        if(!near(mid,limit+.55)) continue;
        const id=key(mid);
        if(details && near(mid,1.85)) posts.set(id,{p:mid,detail:true,limit:Math.min(limit,3.35)});
        const points=[];
        for(let i=0;i<arc.length;i+=stride) {
          const p=i===4 ? mid : apply(cell,arc[i]);
          const q=relative(point,p),r2=q[0]*q[0]+q[1]*q[1];
          if(i===0 && (posts.get(key(p))?.limit??0)<limit) posts.set(key(p),{p,limit});
          points.push({q,maxTurn:turnLimit(r2,limit)});
        }
        const offset=-Math.round(points[4/stride].q[2]/PERIOD);
        for(let k=offset-layers;k<=offset+layers;k++) {
          const height=k*PERIOD;
          let prev=null;
          for(const sample of points) {
            const {q:[x,y,t],maxTurn}=sample;
            const next=Math.abs(t+height)<=maxTurn ? project(null,limit,[x,y,t+height]) : null;
            line(prev,next,false);
            if(next && sample===points[0]) wire.node(next.v,next.alpha);
            prev=next;
          }
        }
      }
    }
    for(const {p,detail=false,limit} of posts.values()) {
      const [x,y]=relative(point,p),t=turnLimit(x*x+y*y,limit);
      const step=near(p,2.3) ? .28 : .56;
      let prev=null;
      for(let i=-Math.floor(t/step);i*step<=t;i++) {
        const next=project(null,limit,[x,y,i*step]);
        line(prev,next,detail);
        prev=next;
      }
    }
    return;
  }
  const {posts,byCenter}=mesh(depth);
  // Each shared vertical post is drawn only once. Its projection usually
  // curves, so trace the entire fibre through the nearby layer range.
  for(const {p,detail} of posts.values()) {
    if((detail && !details) || !near(p,detail ? 1.85 : radius)) continue;
    const [x,y]=p,mid=point[2]+2*Math.atan2(x*point[1]-y*point[0],1-x*point[0]-y*point[1]);
    let prev=null;
    for(let i=-steps;i<=steps;i++) {
      const next=project([x,y,mid+i*.28]);
      line(prev,next,detail);
      prev=next;
    }
  }
  for(const {center,lines} of byCenter) {
    if(!near(center,radius+.87)) continue;
    for(const arc of lines) {
      if(!near(arc[4],radius+.55)) continue;
      const z=relative(point,arc[4])[2];
      const offset=-Math.round(z/PERIOD);
      for(let k=offset-layers;k<=offset+layers;k++) {
        const height=k*PERIOD;
        let prev=null;
        for(const [x,y,t] of arc) {
          const next=project([x,y,t+height]);
          line(prev,next,false);
          if(!prev && next && x===arc[0][0] && y===arc[0][1]) wire.node(next.v,next.alpha);
          prev=next;
        }
      }
    }
  }
}
