import {productView} from '../product/view.js';
import {pentagon} from '../patterns.js';
import {deepHorizon} from '../depth.js';
import {groupColumns,sampleColumns,viewTest,fadeCopy,detailOpacity} from './sampling.js';
import {add,sub,scale} from '../../core/vector.js';
import {nextLevel} from '../volume/boundaries.js';
import {model,R,inner,unpack,axes} from './model.js';

const A=Math.PI/5;
const ch=Math.cosh(pentagon.inradius),sh=Math.sinh(pentagon.inradius);
export const radius=pentagon.radius;
const co=Math.cosh(radius),so=Math.sinh(radius);
export const side=R*pentagon.side;
const ring=(r,w,phase)=>Array.from({length:5},(_,i)=>
  [r*Math.cos(2*i*A+phase),r*Math.sin(2*i*A+phase),w]);
export const vertices=ring(so,co,0);
export const mirrors=ring(ch,sh,A);
const reflect=(p,n)=>sub(p,scale(n,2*inner(p,n)));
export const act=(p,steps)=>steps.reduce(reflect,p);
const undo=(p,steps)=>steps.reduceRight(reflect,p);

// Recover the time component at every step. This prevents a tiny
// initial norm error being amplified by a long sequence of reflections.
export function reflectPoint(p,n) {
  const [x,y]=reflect(p,n);
  return [x,y,Math.hypot(1,x,y)];
}

export function fold(p,steps=[]) {
  let q=p.slice(0,3);
  for(let i=0;i<80;i++) {
    let violation=1e-10,wall=null;
    for(const n of mirrors) {
      const d=inner(q,n);
      if(d>violation) {wall=n;violation=d;}
    }
    if(!wall) break;
    q=reflectPoint(q,wall);
    steps.push(wall);
  }
  return q;
}

// Generate only the finite part of an orbit needed by the renderer.
// A violated mirror reflection decreases w (distance from the origin),
// so reversing a folding path never leaves this bound. A point on a
// mirror may be reached by several paths and must appear only once.
export const key=p=>Math.round(p[0]*1e6)+','+Math.round(p[1]*1e6);
export function patch(start,range) {
  const limit=Math.cosh(range),seen=new Set(),queue=[];
  function insert(p,steps) {
    if(p[2]>limit) return;
    const id=key(p);
    if(seen.has(id)) return;
    seen.add(id);
    queue.push({p,steps});
  }
  insert(start,[]);
  for(let i=0;i<queue.length;i++) {
    const {p,steps}=queue[i];
    for(const n of mirrors) insert(reflect(p,n),[...steps,n]);
  }
  return queue;
}
export function edge() {
  // Look straight down a vertical edge with the pentagon center above
  // the reticle. The four horizontal edges then fan out at ±45°, ±135°.
  return {position:[...vertices[0],side/2],heading:-Math.PI/2,pitch:-Math.PI/2};
}
export function hit(pose,ray) {
  const [x,y,z]=unpack(pose,ray),speed=Math.hypot(x,y);
  let d=nextLevel(pose.position[3],z,side);
  if(speed>1e-10) {
    const [right,north]=axes(pose);
    const v=add(scale(right,x/speed),scale(north,y/speed)),steps=[];
    // Use a forward probe to choose the outgoing chamber on shared walls.
    fold(add(pose.position,scale(v,1e-8)),steps);
    const p=steps.reduce(reflectPoint,pose.position);
    const tangent=act(v,steps);
    const projected=add(tangent,scale(p,inner(p,tangent)));
    const u=scale(projected,1/Math.sqrt(inner(projected,projected)));
    // Solve <p cosh(t) + u sinh(t), n> = 0 for each facing side.
    for(const n of mirrors) {
      const b=inner(u,n);
      if(b<1e-10) continue;
      const ratio=-inner(p,n)/b;
      if(ratio>1e-9 && ratio<1) d=Math.min(d,R*Math.atanh(ratio)/speed);
    }
  }
  return Number.isFinite(d) ? model.pointAt(pose,ray,d) : null;
}

// An exact wall seed has a reflection that fixes it. Restore that
// constraint after large boosts to avoid duplicate near-coincident orbits.
// At a vertex the two normals are perpendicular, so projections commute.
function seed(source) {
  let q=fold(source);
  for(const n of mirrors) {
    const d=inner(q,n);
    if(Math.abs(d)<2e-7) q=sub(q,scale(n,d));
  }
  return scale(q,1/Math.sqrt(-inner(q,q)));
}

const label=steps=>steps.reduce((bits,n)=>bits^(1<<mirrors.indexOf(n)),0);
let groups;
export function distantColumns(center,steps,full,reach) {
  // At radius 9.5 this covers the whole marker horizon including both
  // circumradii, and every wire post still visible through distance fog.
  groups??=groupColumns(patch([0,0,1],9.5).map(cell=>({...cell,label:label(cell.steps)})));
  return sampleColumns(groups,label(steps),full,reach,(cell,ch)=>-inner(center,cell.p)<=ch);
}

const range=2.35,extended=3.85,cache=new WeakMap();
export const repeat={
  reach:range*R,
  explanation:'Mirroring a pentagon across its sides fills a horizontal layer. Every layer repeats by the same vertical step. A dot on a shared wall appears there only once.',
  isSource(p,q) {
    if(Math.abs(p[2]-q[2])>1e-5*p[2]) return false;
    const delta=sub(p,q);
    return Math.abs(p[3]-q[3])<1e-7 && inner(delta,delta)<1e-13;
  },
  range:depth=>R*deepHorizon(depth,range,extended),
  detailOpacity,
  prepare(eye,depth=1,view) {
    const reach=R*deepHorizon(depth,range,extended);
    const limit=Math.cosh(reach/R),layers=Math.floor(reach/side+.5);
    const steps=[],center=fold(eye,steps);
    if(depth>2) {
      const columns=distantColumns(center,steps,extended,reach/R);
      const visible=view && viewTest(view);
      const [right,north]=view ? axes(view.pose).map(v=>act(v,steps)) : [];
      const frame=view && productView(view.pose);
      return source=>{
        const local=seed(source),result=[],seen=new Set();
        const level=Math.round((eye[3]-source[3])/side);
        for(const {cell,limit} of columns) {
          const q=act(local,cell.steps);
          const arc=Math.acosh(Math.max(1,-inner(center,q)));
          if(arc>limit) continue;
          const id=key(q);
          const factor=visible && (arc ? R*arc/Math.sinh(arc) : R);
          const u=visible && factor*inner(q,right),v=visible && factor*inner(q,north);
          let world;
          const dz=R*Math.sqrt(limit*limit-arc*arc);
          for(let k=level-layers;k<=level+layers;k++) {
            const z=source[3]+k*side,h=z-eye[3];
            if(Math.abs(h)>dz || (visible && !visible(...frame.local(u,v,h)))) continue;
            const key3=id+','+k;
            if(seen.has(key3)) continue;
            seen.add(key3);
            if(!world) {
              const [x,y]=undo(q,steps);
              world=[x,y,Math.hypot(1,x,y)];
            }
            result.push(fadeCopy([...world,z],Math.sqrt(arc*arc+(h/R)**2),limit,reach/R));
          }
        }
        return result;
      };
    }
    return source=>{
      let orbit=cache.get(source);
      if(!orbit || (depth>1 && !orbit.extended)) {
        const bound=(depth>1 ? extended : range)+radius;
        orbit={bases:patch(seed(source),bound).map(({p})=>p),extended:depth>1};
        cache.set(source,orbit);
      }
      const result=[],level=Math.round((eye[3]-source[3])/side);
      for(const q of orbit.bases) {
        const c=-inner(center,q);
        if(c>limit) continue;
        const arc=R*Math.acosh(Math.max(1,c));
        const [x,y]=undo(q,steps),w=Math.hypot(1,x,y);
        for(let k=level-layers;k<=level+layers;k++) {
          const z=source[3]+k*side;
          if(arc**2+(z-eye[3])**2<=reach**2) result.push([x,y,w,z]);
        }
      }
      return result;
    };
  }
};
