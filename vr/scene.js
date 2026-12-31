import {clamp,scale} from '../core/vector.js';
import {markerImages,locate} from '../core/atlas.js';
import {radiusFor} from '../geometry/depth.js';
import {palette} from '../render/palette.js';
import {wave} from '../experiments/wave.js';

// Inherit the page slider until a headset-only override is selected.
export const depthFor=state=>state.vrDepth ?? state.settings.viewDepth;

// The closest few cells are enough while the first deep grid is prepared
// and when selecting the six secondary wave sources.
export function nearDepth(state) {
  return Math.min(depthFor(state),{
    euclidean:1.55,hyperbolic:1,spherical:4,product:1.3,h2r:1.15,nil:.68,sol:.68,sl2:.55
  }[state.active]);
}

export function eyeLens(renderer) {
  const m=renderer.matrix,f=renderer.focal;
  // Conservative bounds for the tiling traversals. The GPU uses the
  // headset's complete (usually off-center) projection for each eye.
  return {f,cx:f*(1+Math.abs(m[8]))/m[0],cy:f*(1+Math.abs(m[9]))/m[5]};
}

function metres(v,k) {return [v[0]*k,v[1]*k,v[2]*k];}
function spherical(v,w,k) {
  const length=Math.hypot(v[0],v[1],v[2]);
  return metres(v,length>1e-10 ? k*Math.atan2(length,w)/length : 0);
}

// A hyperboloid camera returns sinh(distance/R) times the unit sight
// direction. At 110 units that would put a dot 299,371 metres away,
// beyond the headset clipping plane. Keep direction and restore length.
export function hyperbolicVector(v,k) {
  const length=Math.hypot(v[0],v[1],v[2]);
  return metres(v,length ? k*Math.asinh(length)/length : k);
}

// The desktop lens only needs directions. Recover depth before submitting
// strokes, particles and markers to the same depth buffer. In S³, sin(d/R)
// decreases again past a hemisphere, so use the arc length instead.
function wireFor(renderer,entry,lens,units) {
  const {model,cells}=entry;
  const k=(model.k || model.id==='sol-v1' ? model.R : 1)/units;
  const project=model.k===1 ? v=>spherical(v,v[3],k) :
    model.k===-1 ? v=>hyperbolicVector(v,k) : k===1 ? v=>v : v=>metres(v,k);
  return {
    lens,node(){},
    edge(a,b,alpha,detail=false,ends=true,shade) {
      if(a[2]<=0 && b[2]<=0) return;
      if(shade && detail) {
        const d=Math.hypot(a[0]+b[0],a[1]+b[1],a[2]+b[2]);
        alpha=shade(Math.atan2(d,a[3]+b[3]),true);
      }
      if(alpha<.025) return;
      const weight=clamp(lens.f/780,.8,1.8);
      // In Sol the nearest layer can already be deep in the fade.
      if(model.id==='sol-v1') alpha=alpha**.69;
      renderer.line(project(a),project(b),cells.tint,Math.min(1,alpha*1.14),
        weight*(detail?1.15:1.15+1.9*alpha));
    }
  };
}

function imageVector(im,units) {
  return scale(im.direction,im.distance/units);
}

function drawMarkers(renderer,state,eye,depth,lens,units,pass) {
  const {model,repeat}=state.entry;
  const nearby=pass!=='originals' && state.repeating && repeat.prepare(eye.position,depth,{pose:eye,lens});
  const reach=radiusFor(repeat,depth);
  const denseReach=radiusFor(repeat,2);
  const fadeWidth=Math.min(reach/3,repeat.fadeWidth?.(depth) ?? Infinity);
  function draw(images,tint,copy,weight=1) {
    for(const im of images) {
      if(im.direction[2]<=0 || (im.long && state.repeating && repeat.shortOnly)) continue;
      const distance=im.distance;
      const style=copy && repeat.copyStyle?.(distance);
      const fade=copy && Number.isFinite(reach)?clamp((reach-distance)/fadeWidth,0,1):1;
      const far=copy ? Math.min(1,denseReach/distance) : 1;
      const alpha=copy ? .84*fade*weight*far**1.65*(style?.opacity ?? 1):1;
      if(alpha<.025) continue;
      const angular=(copy ? .098 : .153)/(im.spread ?? distance);
      const size=clamp(angular*(style?.scale ?? 1),copy ? .0024*far : .005,.04);
      renderer.dot(imageVector(im,units),tint,im.long ? .5*alpha : alpha,Math.max(1,size*lens.f));
    }
  }
  for(const point of state.points) {
    const p=locate(model,point,eye.address),tint=palette[point.color].base;
    if(pass!=='copies') draw(markerImages(model,eye,point,p),tint,false);
    if(nearby) for(const q of nearby(point.position)) {
      if(!p || !repeat.isSource(p,q)) draw(model.images(eye,q),tint,true,repeat.detailOpacity?.(q));
    }
  }
}

const forward=[0,0,1];
export function aimRay(state,controller,units) {
  const {model,cells}=state.entry;
  const target=state.onGrid ? cells.hit(controller,forward) : model.pointAt(controller,forward,state.distance);
  if(!target || !model.pointValid(target)) return null;
  const distance=state.onGrid?model.images(controller,target)[0]?.distance:state.distance;
  if(!distance) return null;
  const samples=[];
  const n=model.k || model.id==='euclidean-v1'?1:Math.min(14,Math.ceil(distance/1.2));
  for(let i=0;i<n;i++) {
    const t=Math.min(.09*units,distance*.25);
    samples.push(model.pointAt(controller,forward,t+(distance-t)*i/n));
  }
  samples.push(target);
  return {target,samples,controller};
}

// A wave snaps to a saved marker under the ray. Else it starts at the
// ray tip without inserting a marker into the user's point history.
export function waveSource(state,ray) {
  const {model,repeat}=state.entry;
  const {controller:pose}=ray;
  let best=Math.cos(.046),source;
  // Only test the narrow cone around the target ray, once at trigger time.
  const orbit=state.repeating && repeat.prepare(pose.position,depthFor(state),{
    pose,lens:{f:1000,cx:50,cy:50}
  });
  function consider(images,point) {
    for(const image of images) {
      if(image.long && orbit && repeat.shortOnly) continue;
      if(image.direction[2]>best) {best=image.direction[2];source=point;}
    }
  }
  for(const point of state.points) {
    const p=locate(model,point,pose.address);
    consider(markerImages(model,pose,point,p),point);
    if(orbit) for(const q of orbit(point.position)) {
      if(p && repeat.isSource(p,q)) continue;
      consider(model.images(pose,q),{position:q,address:pose.address,color:point.color});
    }
  }
  return source ?? {position:ray.target,address:ray.controller.address,color:state.color};
}

function drawRay(renderer,model,eye,ray,units,tint) {
  let prev;
  for(const p of ray.samples) {
    const im=model.images(eye,p)[0];
    const v=im && imageVector(im,units);
    if(prev && v) renderer.line(prev,v,'#c4f9ff',.46,1.65);
    prev=v;
  }
  if(prev) {
    renderer.dot(prev,tint,.94,Math.max(4,renderer.focal*.007));
    renderer.dot(prev,'#ffffff',1,Math.max(1.7,renderer.focal*.003));
  }
}

// Integrate the particle paths once per frame. Each eye then computes
// its own geodesic direction to those same world-space samples.
export class Pulse {
  constructor(state,point) {
    const {entry,active,count}=state;
    this.point=point;
    this.tint=palette[point.color].base;
    this.n=Math.min(count,({sl2:128,sol:96,nil:192,h2r:320})[active] ?? 512);
    this.front=wave(entry,point.position,this.n,point.address);
    this.radius=0;
    this.history=[];
  }
  advance(state,head,seconds) {
    this.radius+=seconds*3;
    if(this.radius>this.front.maxRadius) return false;
    const {model,repeat}=state.entry;
    const p=locate(model,this.point,head.address);
    if(this.address!==head.address || state.repeating!==this.repeating) {
      this.address=head.address;
      this.repeating=state.repeating;
      this.longPath=model.k===1 && (!state.repeating || !repeat.shortOnly);
      this.history=[];
      this.current=null;
      this.centers=[];
      if(state.repeating) {
        const copies=repeat.prepare(head.position,nearDepth(state))(this.point.position);
        const ranked=[];
        for(const q of copies) {
          if(p && repeat.isSource(p,q)) continue;
          const d=model.k===1 ? -model.inner(head.position,q) : model.images(head,q)[0]?.distance;
          if(Number.isFinite(d)) ranked.push({q,d});
        }
        ranked.sort((a,b)=>a.d-b.d);
        this.centers=ranked.slice(0,6).map(c=>c.q);
      }
    }
    const previous=this.history[0];
    if(!state.trails) this.history=[];
    else if(this.current && (!previous || this.radius-previous.r>=.55)) {
      this.history.unshift(this.current);
      this.history.length=Math.min(6,this.history.length);
    }
    const dots=p?this.front.sample(this.radius,p):[];
    const primary=dots.length;
    const perCopy=Math.ceil(this.n/6);
    for(const q of this.centers) dots.push(...this.front.sample(this.radius,q,perCopy));
    this.current={dots,primary,r:this.radius};
    return true;
  }
  draw(renderer,model,eye,units) {
    const project=this.front.projector(eye);
    const k=(model.k || model.id==='sol-v1'?model.R:1)/units;
    function vector(p) {
      const v=project(p);
      if(!v) return null;
      return model.k===1 ? spherical(v,model.inner(eye.position,p),k) :
        model.k===-1 ? hyperbolicVector(v,k) : metres(v,k);
    }
    const {dots,primary}=this.current;
    const stride=Math.ceil(this.n/64);
    for(let i=0;i<dots.length;i++) {
      let v=vector(dots[i]);
      if(!v) continue;
      const original=i<primary;
      renderer.dot(v,this.tint,original?1:.56,Math.max(1.55,renderer.focal*(original ? .0036 : .0023)));
      if(this.longPath && v[2]<0) {
        const d=Math.hypot(...v);
        if(d>1e-8) renderer.dot(metres(v,1-2*Math.PI*model.R/(units*d)),this.tint,.38,2);
      }
      if(i%stride || !original) continue;
      for(const sample of this.history) {
        if(i>=sample.primary) break;
        const u=vector(sample.dots[i]);
        if(!u || (model.k!==-1 && Math.hypot(u[0]-v[0],u[1]-v[1],u[2]-v[2])>4/units)) break;
        renderer.line(v,u,this.tint,.55*(1-(this.radius-sample.r)/3.7),1.6);
        v=u;
      }
    }
  }
}

export function drawField(renderer,state,eye,units,depth,lens,pass='all') {
  if(pass!=='originals' && state.settings.grid) {
    state.entry.cells.draw(eye,wireFor(renderer,state.entry,lens,units),false,depth);
  }
  drawMarkers(renderer,state,eye,depth,lens,units,pass);
}

export function drawEye(renderer,state,eye,units,ray,pulse,background) {
  const lens=eyeLens(renderer);
  const cached=background?.draw(renderer,state,eye,units);
  const depth=background && !cached ? nearDepth(state) : depthFor(state);
  drawField(renderer,state,eye,units,depth,lens,cached?'originals':'all');
  pulse?.draw(renderer,state.entry.model,eye,units);
  if(ray) drawRay(renderer,state.entry.model,eye,ray,units,palette[state.color].base);
}
