import {productView} from '../product/view.js';
import {axes,inner,R as planeR} from '../h2r/model.js';
import {act,fold as planeFold,mirrors as normals,reflectPoint,side} from '../h2r/tiling.js';
import {frame,relative as diskRelative,logOrigin,R as liftR} from '../sl2/model.js';
import {apply,fold as liftFold,mirrors,PERIOD} from '../sl2/lattice.js';

// A word lists pentagon side reflections in application order, from the
// initial chart to the current chart. Then translate by 'level' periods.
// Choose changes of chart with even parity for each of the five generators.
// This preserves handedness AND the thinning of the distant columns.
const home={word:'',level:0};
function mask(word) {
  let bits=0;
  for(const i of word) bits^=1<<i;
  return bits;
}
function valid(a) {
  return a===undefined || Boolean(a && typeof a.word==='string' && /^[0-4]*$/.test(a.word)
    && mask(a.word)===0 && Number.isSafeInteger(a.level));
}
function balanced(p,lift) {
  const steps=[];
  if(lift) liftFold(p,steps);
  else planeFold(p,steps);
  let word=lift ? steps.join('') : steps.map(n=>normals.indexOf(n)).join('');
  const bits=mask(word);
  // The 32 fixed suffixes move the pentagon center at most 4.071 radii.
  // Even with the circumradius added, the new eye is inside 5 radii.
  for(let i=0;i<5;i++) if(bits&(1<<i)) word+=i;
  return word;
}

// Each mirror is an involution. Adjacent sides meet at right angles,
// so their reflections commute on the base. Scan past commuting letters
// to cancel inverse pairs before ever evaluating coordinates.
// In the cover, swapping adjacent letters adds a whole turn (four fibre
// periods), or three turns across the 4/0 seam for the chosen lifts.
// Each subsequent mirror reverses the sign of a fibre translation.
function combine(prefix,suffix,level,lift) {
  const result=prefix.split('');
  let turns=0;
  for(const i of suffix) {
    let j=result.length-1,sign=1,change=0;
    for(;j>=0 && result[j]!==i;j--) {
      const d=i-result[j];
      if(Math.abs(d)!==1 && Math.abs(d)!==4) break;
      change+=sign*Math.sign(d)*(Math.abs(d)===4 ? 3 : 1);
      sign=-sign;
    }
    turns=-turns;
    if(result[j]===i) {
      result.splice(j,1);
      turns+=change;
    } else result.push(i);
  }
  return {word:result.join(''),level:level+(lift ? 4*turns : 0)};
}
// Keep the radial scale separately when a disk point would round to
// its boundary. For q' = (a+q)/(1+conj(a)q), the quantity D=(1-|q|²)^-½
// gains a factor sqrt(1-|a|²)/|1-conj(a)q'|. Reflection about a diameter
// leaves D unchanged. No large coordinates enter a saved point.
const diskLog=p=>-.5*Math.log1p(-p[0]*p[0]-p[1]*p[1]);
const correction=(a,p)=>diskLog(a)+Math.log(Math.hypot(1-a[0]*p[0]-a[1]*p[1],a[0]*p[1]-a[1]*p[0]));
function reflect(p,word,lift) {
  let q=p,logScale=0;
  for(const i of word) {
    if(lift) {
      if(!logScale && q[0]**2+q[1]**2>.9999) logScale=diskLog(q);
      q=apply(mirrors[i],q);
      if(logScale) logScale-=correction(mirrors[i].center,q);
    } else {
      q=logScale ? act(q,[normals[i]]) : reflectPoint(q,normals[i]);
      if(q[2]>1e100) {
        logScale+=Math.log(q[2]);
        q=[q[0]/q[2],q[1]/q[2],1];
      }
    }
  }
  return {position:lift ? [...q] : [q[0],q[1],q[2],p[3]],logScale};
}

function image(v) {
  const distance=Math.hypot(...v);
  return distance>1e-9 ? {direction:v.map(x=>x/distance),distance} : null;
}

function travel(lift) {
  const z=lift ? 2 : 3,period=lift ? PERIOD : side;
  const outside=(p,r)=>lift ? Math.hypot(p[0],p[1])>Math.tanh(r/2) : p[2]>Math.cosh(r);

  function recenter(pose,address=home) {
    const p=pose.position;
    const word=outside(p,5) ? balanced(p,lift) : '';
    if(!word && Math.abs(p[z])<1024*period) return null;
    const {position}=reflect(p,word,lift);
    let heading=pose.heading;
    if(word && lift) {
      // For an even word the lifted angle change is exactly the rotation
      // of the disk derivative. Heading measures clockwise from north.
      heading+=p[2]-position[2];
    } else if(word) {
      const north=act(axes(pose)[1],Array.from(word,i=>normals[i]));
      const [x,y]=axes({position,heading:0});
      heading=Math.atan2(inner(north,x),inner(north,y));
    }
    const level=-Math.round(position[z]/period);
    position[z]+=level*period;
    const next=combine(address.word,word,address.level+level,lift);
    return {pose:{...pose,position,heading},address:next.word || next.level ? next : undefined};
  }

  // Addresses can be very long even for nearby points. Strip the shared
  // prefix first and keep only the reduced relative word per chart pair.
  const paths=new WeakMap();
  function relative(from=home,to=home) {
    if(!paths.has(from)) paths.set(from,new WeakMap());
    const cache=paths.get(from);
    if(!cache.has(to)) {
      let n=0;
      while(n<from.word.length && from.word[n]===to.word[n]) n++;
      const back=from.word.slice(n).split('').reverse().join('');
      cache.set(to,{...combine(back,to.word.slice(n),to.level-from.level,lift),points:new WeakMap()});
    }
    return cache.get(to);
  }
  function target(p,from,to) {
    const {word,level,points}=relative(from,to);
    if(!points.has(p)) {
      const result=reflect(p,word,lift);
      result.position[z]+=level*period;
      points.set(p,result);
    }
    return points.get(p);
  }
  function locate(p,from=home,to=home) {
    if(from===to) return p;
    const {position:q,logScale}=target(p,from,to);
    // Keep originals in their own charts. A marker beyond this projection
    // window can be resolved again from its unchanged address on return.
    return (lift || !logScale) && q.every(Number.isFinite) && !outside(q,26)
      && Math.abs(q[z])<=(lift ? 1e6/liftR : 1e9) ? q : null;
  }
  function remoteImage(pose,point) {
    const {position:q,logScale}=target(point.position,point.address,pose.address);
    if(lift) {
      const ray=diskRelative(pose.position,q);
      const logD=logScale ? logScale+correction(pose.position,q) : undefined;
      return image(frame(pose).local(logOrigin(ray,logD)));
    }
    const [right,north]=axes(pose);
    const x=inner(q,right),y=inner(q,north),r=Math.hypot(x,y);
    const arc=logScale ? Math.log(2*r)+logScale : Math.asinh(r);
    const k=r ? planeR*arc/r : planeR;
    return image(productView(pose).local(k*x,k*y,q[3]-pose.position[3]));
  }
  return {recenter,locate,remoteImage,valid};
}

export const h2rTravel=travel(false);
export const sl2Travel=travel(true);
