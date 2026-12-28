import {needsSplit} from '../../render/curve.js';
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

export function fold(p,steps) {
  let world=identity;
  for(let i=0;i<80;i++) {
    const j=normals.findIndex(n=>violation(p,n)>1e-11);
    if(j<0) break;
    steps?.push(j);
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
  const [x,y]=relative(a,b),r=Math.hypot(x,y),length=Math.atanh(r);
  const samples=new Map([[0,a],[8,b]]);
  return i=>{
    if(!samples.has(i)) {
      const s=Math.tanh(i*length/8)/r;
      const [u,v]=translate(a,x*s,y*s,0);
      samples.set(i,[u,v,a[2]]);
    }
    return samples.get(i);
  };
}
const arcs=n5.map(i=>side(corners[i],corners[(i+1)%5]));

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
  const layers=Math.floor(Math.SQRT2*radius/PERIOD+.5);
  const {lens}=wire;
  // Pad the view cone so a curve crossing a screen edge is still refined.
  const sx=lens && lens.cx/lens.f+.12,sy=lens && lens.cy/lens.f+.12;
  function sample([x,y,t],limit) {
    return {x,y,t,turn:turnLimit(x*x+y*y,limit)};
  }
  function project({x,y,t,turn},offset,limit) {
    t+=offset;
    if(Math.abs(t)>turn || (x*x+y*y<1e-22 && Math.abs(t)>=2*Math.PI)) return null;
    const ray=logOrigin([x,y,t]);
    const d=Math.hypot(...ray);
    if(d>=limit*R || d<1e-8) return null;
    const v=local(ray),z=v[2];
    const outside=!lens ? 0 : z<=0 ? 1 :
      (v[0]>sx*z ? 2:0) | (v[0]< -sx*z ? 4:0) |
      (v[1]>sy*z ? 8:0) | (v[1]< -sy*z ? 16:0);
    const falloff=limit===radius ? 1 : Math.min(1,(limit-d/R)/.4);
    return {v,alpha:falloff*(1-(d/max)**1.65)**1.6,outside};
  }
  // Sample the original lifted edge, never a straight interpolation of
  // the projected endpoints. This also resolves partial segments where
  // a rim or post leaves the distance window between two coarse samples.
  function line(a,b,i,j,evaluate,detail,level=0) {
    if(!a && !b) return;
    const weight=detail ? .14 : .43;
    if(lens) {
      if((a??b).outside & (b??a).outside) return;
      if(Math.max(a?.alpha??0,b?.alpha??0)*2*weight<.012) return;
      const mid=(i+j)/2,m=evaluate(mid);
      const inFront=a && m && b && Math.min(a.v[2],m.v[2],b.v[2])>.0001;
      const tolerance=(a && b && a.alpha+b.alpha<.4 ? .28 : .20)/lens.f;
      if(!inFront || needsSplit(a.v,m.v,b.v,tolerance)) {
        // At the cut locus the inverse direction can jump. Never bridge
        // a jump with a long chord when the refinement budget runs out.
        if(level===8) return;
        line(a,m,i,mid,evaluate,detail,level+1);
        line(m,b,mid,j,evaluate,detail,level+1);
        return;
      }
    }
    if(a && b && (depth<=2 || a.v[2]>0 || b.v[2]>0)) wire.edge(a.v,b.v,(a.alpha+b.alpha)*weight,detail,false);
  }
  const near=([x,y],r)=>{
    const u=x-point[0],v=y-point[1];
    return u*u+v*v<Math.sinh(r/2)**2*(1-x*x-y*y)*(1-point[0]**2-point[1]**2);
  };
  const columns=depth>2 ? distantColumns(point,world,3.35,radius) :
    cells(depth).map(cell=>({cell,limit:radius}));
  const posts=new Map();
  for(const {cell,limit} of columns) {
    if(!near(cell.center,limit+.87)) continue;
    const stride=depth<=2 || near(cell.center,1.5) ? 1 : near(cell.center,2.7) ? 2 : 4;
    for(const arc of arcs) {
      const mid=apply(cell,arc(4));
      if(!near(mid,limit+.55)) continue;
      if(details && near(mid,1.85)) posts.set(key(mid),{p:mid,detail:true,limit:Math.min(limit,3.35)});
      const corner=apply(cell,arc(0)),id=key(corner);
      if((posts.get(id)?.limit??0)<limit) posts.set(id,{p:corner,limit});
      // Every layer of a column has the same disk samples. Only the
      // unwrapped angle changes, so reuse each transformed sample.
      const samples=[];
      function at(i) {
        const p=i===0 ? corner : i===4 ? mid : apply(cell,arc(i));
        return sample(relative(point,p),limit);
      }
      for(let i=0;i<=8;i+=stride) samples[i]=at(i);
      const offset=-Math.round(samples[4].t/PERIOD);
      for(let k=offset-layers;k<=offset+layers;k++) {
        const height=k*PERIOD;
        const evaluate=i=>project(samples[i]??=at(i),height,limit);
        let prev=project(samples[0],height,limit);
        if(prev) wire.node(prev.v,prev.alpha);
        for(let i=stride;i<=8;i+=stride) {
          const next=project(samples[i],height,limit);
          line(prev,next,i-stride,i,evaluate,false);
          prev=next;
        }
      }
    }
  }
  // One continuous fibre per shared post, including the final partial
  // step on each side of the visible window.
  for(const {p,detail=false,limit} of posts.values()) {
    if(!near(p,limit)) continue;
    const [x,y]=relative(point,p),base=sample([x,y,0],limit);
    const step=depth<=2 || near(p,2.3) ? .28 : .56;
    const count=Math.ceil(base.turn/step);
    const evaluate=i=>project(base,i*step,limit);
    let prev=null;
    for(let i=-count;i<=count;i++) {
      const next=evaluate(i);
      if(i>-count) line(prev,next,i-1,i,evaluate,detail);
      prev=next;
    }
  }
}
