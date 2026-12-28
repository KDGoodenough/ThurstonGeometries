import {side} from '../volume/flat.js';
import {SIDE} from '../product/model.js';
import {S} from '../nil/model.js';
import {translate} from '../nil/lattice.js';
import {H,L,layer,planar} from '../sol/frame.js';
import {R} from '../sol/geodesic.js';

// Addresses carry local positions back to the original chart. All of
// these translations preserve the camera's orthonormal basis. Subtract
// addresses exactly before converting a relative displacement to doubles.
const origin=['0','0','0'];
const integer=v=>typeof v==='string' && /^(?:0|-?[1-9]\d*)$/.test(v);
const valid=n=>a=>a===undefined || (Array.isArray(a) && a.length===n && Array.from(a).every(integer));
function moved(pose,position,indices) {
  const address=indices.some(i=>i!==0n) ? indices.map(String) : undefined;
  return {pose:{...pose,position},address};
}

// Euclidean cubes translate independently. A stack of spherical squares
// needs only the line translation, leaving its S² frame unchanged.
function translations(period,start,n) {
  return {
    valid:valid(n),
    recenter(pose,address=origin) {
      const coords=pose.position.slice(start);
      if(coords.every(x=>Math.abs(x)<=1e6)) return null;
      const steps=coords.map(x=>Math.round(x/period));
      const position=[...pose.position.slice(0,start),...coords.map((x,i)=>x-period*steps[i])];
      return moved(pose,position,steps.map((d,i)=>BigInt(address[i])+BigInt(d)));
    },
    locate(p,from=origin,to=origin) {
      const q=p.slice();
      for(let i=0;i<n;i++) q[start+i]+=period*Number(BigInt(from[i])-BigInt(to[i]));
      return q.every(x=>Math.abs(x)<2**44) ? q : null;
    }
  };
}
export const flatTravel=translations(side,0,3);
export const prismTravel=translations(SIDE,3,1);

export const nilTravel={
  valid:valid(3),
  recenter(pose,address=origin) {
    const [x,y,z]=pose.position;
    if(Math.max(Math.abs(x),Math.abs(y))<=8192 && Math.abs(z)<=1e6) return null;
    // Even horizontal shifts preserve the sampling parity of far columns.
    const i=2*Math.round(x/(2*S)),j=2*Math.round(y/(2*S));
    const b=y-S*j,c=z-i*b,k=Math.round(c/S);
    // (u,v,w)(i,j,k) = (u+i,v+j,w+k+u*j) in lattice coordinates.
    const [u,v,w]=address.map(BigInt);
    return moved(pose,[x-S*i,b,c-S*k],[u+BigInt(i),v+BigInt(j),w+BigInt(k)+u*BigInt(j)]);
  },
  locate(p,from=origin,to=origin) {
    const [u,v,w]=to.map(BigInt);
    const i=BigInt(from[0])-u,j=BigInt(from[1])-v,k=BigInt(from[2])-w-u*j;
    const q=translate(p,Number(i),Number(j),Number(k));
    return q.every(x=>Math.abs(x)<2**40) ? q : null;
  }
};

// One Sol layer acts on the horizontal lattice by M = [[2,1],[1,1]].
// The address (u,v,h) applies the horizontal translation FIRST, then
// the layer shift. Only differences of layer numbers enter M's exponent.
function power(u,v,k) {
  for(let n=0;n<k;n++) [u,v]=[2n*u+v,u+v];
  for(let n=0;n>k;n--) [u,v]=[u-v,2n*v-u];
  return [u,v];
}

// A long vertical climb stretches one horizontal axis exponentially.
// Keep the subcell fractions on a fine dyadic lattice at chart changes:
// M and M⁻¹ preserve it exactly, so descending recovers the same fractions.
// Whole shifts by 24 preserve the sampling periods 3, 4 and 8.
const scale=2n**42n,period=24n*scale;
function split(x) {
  const f=((x+period/2n)%period+period)%period-period/2n;
  return [(x-f)/scale,Number(f)/Number(scale)];
}

// Recover the smaller planar component from the exact product XY.
// Otherwise long, nearly axial translations lose it to cancellation.
function offset(i,j) {
  const [x,y]=planar(Number(i),Number(j));
  if(!i && !j) return [0,0];
  const xy=L*L/Math.sqrt(5)*Number(j*j+i*j-i*i);
  return Math.abs(x)>Math.abs(y) ? [x,xy/x] : [xy/y,y];
}

export const solTravel={
  valid:valid(3),
  recenter(pose,address=origin) {
    const p=pose.position,[u,v]=layer(p);
    if(Math.abs(p[2])<=48 && Math.max(Math.abs(u),Math.abs(v))<=96) return null;
    const k=Math.round(p[2]/H),[x,y]=layer(p,0);
    const fixed=t=>BigInt(Math.round(t*Number(scale)));
    const [[i,a],[j,b]]=power(fixed(x),fixed(y),-k).map(split);
    const [m,n,h]=address.map(BigInt),[r,s]=power(m,n,-k);
    return moved(pose,[...planar(a,b),p[2]-k*H],[r+i,s+j,h+BigInt(k)]);
  },
  locate(p,from=origin,to=origin) {
    const k=Number(BigInt(from[2])-BigInt(to[2]));
    // Covers a source at ±112, a camera at ±48 and over 230 units of
    // separation. Skip remote charts before evaluating the matrix power.
    if(Math.abs(k)>32) return null;
    const [u,v]=power(BigInt(from[0]),BigInt(from[1]),k);
    const i=u-BigInt(to[0]),j=v-BigInt(to[1]);
    if(i>2n**68n || i<-(2n**68n) || j>2n**68n || j<-(2n**68n)) return null;
    const [a,b]=offset(i,j),t=Math.exp(k*H/R);
    return [a+p[0]*t,b+p[1]/t,p[2]+k*H];
  }
};
