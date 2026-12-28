import {hyperbolic as H} from '../curved/model.js';
import {boost,shift} from '../curved/frame.js';
import {foldPoint,unstep,relabel} from '../repeat/hyperbolic.js';

// Each address takes a local cube chart to the initial chart. Keep the
// *address* exact, even when the observer is thousands of cells away.
// In the tiling frame write (x,y,z,w)=(√φ X,√φ Y,√φ Z,W). A face step
// has cosh(length)=φ and sinh(length)=√φ, so its entries are a+bφ with
// integer a,b. Since φ²=1+φ, two BigInts suffice for each matrix entry.
const phi=(1+Math.sqrt(5))/2,root=Math.sqrt(phi);
const add=([a,b],[c,d])=>[a+c,b+d];
const mul=([a,b],[c,d])=>[a*c+b*d,a*d+b*c+b*d];
const zero=[0n,0n],one=[1n,0n],minusPhi=[0n,-1n];
const matrix=f=>[0,1,2,3].map(i=>[0,1,2,3].map(j=>f(i,j)));
const identity=matrix((i,j)=>i===j ? one : zero);
const isIdentity=m=>m.every((row,i)=>row.every(([a,b],j)=>a===identity[i][j][0] && b===0n));
const compose=(a,b)=>matrix((i,j)=>a[i].reduce((sum,x,k)=>add(sum,mul(x,b[k][j])),zero));
// Inverse = G⁻¹ Mᵀ G, with G=diag(φ,φ,φ,-1).
const inverse=m=>matrix((i,j)=>{
  const x=m[j][i];
  if(i===3 && j!==3) return mul(minusPhi,x);
  if(i!==3 && j===3) return mul([1n,-1n],x);
  return x;
});

// Match neighbor(): a signed permutation followed by a face reflection.
// For signed face ε, X' = εW − φX and W' = φ(W − εX).
function neighborMatrix(face) {
  const m=matrix((i,j)=>{
    if(i===3) return identity[i][j];
    const axis=relabel(face,i+1);
    return Math.abs(axis)===j+1 ? [BigInt(Math.sign(axis)),0n] : zero;
  });
  const i=Math.abs(face)-1,s=BigInt(Math.sign(face));
  const x=m[i];
  m[i]=x.map((v,j)=>j===3 ? [s,0n] : mul(minusPhi,v));
  m[3]=x.map((v,j)=>j===3 ? [0n,1n] : mul([0n,-s],v));
  return m;
}

// Decimal strings make the same address usable in session storage.
const encode=m=>m.map(row=>row.map(pair=>pair.map(String)));
const decode=a=>a.map(row=>row.map(pair=>pair.map(BigInt)));
const tuple=(v,n,pred)=>Array.isArray(v) && v.length===n && Array.from(v).every(pred);
function valid(address) {
  if(address===undefined) return true;
  if(!tuple(address,4,r=>tuple(r,4,x=>tuple(x,2,n=>typeof n==='string' && /^-?\d+$/.test(n))))) return false;
  const m=decode(address),[a,b]=m[3][3];
  return a>=0n && b>=0n && isIdentity(compose(inverse(m),m));
}

const home={m:identity,inverse:identity,relative:new WeakMap()};
const cache=new WeakMap();
function chart(address) {
  if(address===undefined) return home;
  if(!cache.has(address)) {
    const m=decode(address);
    cache.set(address,{m,inverse:inverse(m),relative:new WeakMap()});
  }
  return cache.get(address);
}

function recenter(pose,address) {
  if(pose.position[3]<=Math.cosh(4)) return null;
  const steps=[],q=foldPoint(pose.position,steps);
  const position=boost(q,shift);
  const frame=pose.frame.map(v=>boost(steps.reduce(unstep,boost(v,-shift)),shift));
  const m=steps.reduce((a,t)=>compose(a,neighborMatrix(t)),chart(address).m);
  return {pose:{...pose,position,frame},address:isIdentity(m) ? undefined : encode(m)};
}

// Cancel the shared journey exactly before projecting nearby points.
// Only convert the relative matrix to doubles, once per chart pair.
function relative(from,to) {
  const a=chart(from),b=chart(to);
  if(!b.relative.has(a)) {
    const m=compose(b.inverse,a.m);
    // Keep at least 60 bits of the largest coefficient. At enormous
    // distances the camera only needs the direction and log scale.
    const [u,v]=m[3][3],bits=Math.max(0,(u|v).toString(2).length-60);
    const n=BigInt(bits),real=([x,y])=>Number(x>>n)+phi*Number(y>>n);
    const rows=m.slice(0,3).map(row=>row.map((x,j)=>real(x)*(j===3 ? root : 1)));
    b.relative.set(a,{rows,bits,scale:2**(-bits)});
  }
  return b.relative.get(a);
}

function transform(position,{rows,scale}) {
  const [x,y,z,w]=boost(position,-shift);
  const p=rows.map(([a,b,c,t])=>{
    if(Math.abs(t)<=scale) return a*x+b*y+c*z+t*w;
    // Before scaling, the row is unit spacelike and the point unit
    // timelike. Complete the square to avoid subtracting two enormous
    // products when a source far from home is close to the new origin.
    const sum=(a/t+x/w)**2+(b/t+y/w)**2+(c/t+z/w)**2;
    return .5*(t*w*sum-scale*scale*w/t+t/w);
  });
  return boost([...p,Math.hypot(scale,...p)],shift);
}

function locate(position,from,to) {
  if(from===to) return position;
  const change=relative(from,to);
  if(change.bits) return null;
  const q=transform(position,change);
  return q[3]<=Math.cosh(25) ? q : null;
}

function remoteImage(pose,point) {
  const change=relative(point.address,pose.address);
  const q=transform(point.position,change);
  const v=H.camera(pose,q),length=Math.hypot(...v);
  if(!length) return null;
  // asinh(length / scale), without forming the possibly infinite ratio.
  const distance=H.R*(Math.log(length+Math.hypot(length,change.scale))+change.bits*Math.LN2);
  const spread=Math.min(Number.MAX_VALUE,H.R*length/change.scale);
  return {direction:v.map(x=>x/length),distance,spread};
}

export const hyperbolicTravel={recenter,locate,remoteImage,valid};
