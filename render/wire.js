import {projectedArc,paintArcs} from './arcs.js';
import {clipSegment} from './clip.js';
import {glow,randomStream} from './film.js';

// Draw geometry-specific edges in local camera coordinates. Batch by
// intensity to keep dense tilings responsive during a flight.
export function wireframe(ctx,lens,tint) {
  const edges=new Map(),vertices=new Map(),arcs=[];
  function node(v,alpha) {
    if(alpha<.095 || v[2]<.0001) return;
    const q=lens.project(v);
    if(!q || !lens.contains(q,6)) return;
    const key=Math.round(q.x*4)+','+Math.round(q.y*4);
    if((vertices.get(key)?.alpha ?? 0)<alpha) vertices.set(key,{...q,alpha});
  }
  // A cheap frustum test avoids allocating five-plane clip records for
  // tens of thousands of segments outside (or wholly inside) the view.
  const sx=lens.cx/lens.f,sy=lens.cy/lens.f;
  function outside([x,y,z]) {
    return (z<.0001 ? 1:0) | (x>sx*z ? 2:0) | (x< -sx*z ? 4:0) |
      (y>sy*z ? 8:0) | (y< -sy*z ? 16:0);
  }
  function edge(a,b,alpha,detail=false,ends=true,shade=null) {
    if(!shade && alpha<.012) return;
    const left=outside(a),right=outside(b);
    if(left & right) return;
    const clipped=(left | right) ? clipSegment(lens,a,b,.0001) : [a,b];
    if(!clipped) return;
    if(shade) {
      arcs.push(projectedArc(lens,...clipped,shade,detail));
      if(!detail && ends) for(const v of [a,b]) node(v,shade(Math.acos(Math.max(-1,Math.min(1,v[3]))),false));
      return;
    }
    const [p,q]=clipped.map(v=>lens.project(v));
    const key=(detail ? -1 : 1)*Math.max(1,Math.round(alpha*64));
    let path=edges.get(key);
    if(!path) { path=new Path2D(); edges.set(key,path); }
    path.moveTo(p.x,p.y);
    path.lineTo(q.x,q.y);
    if(!detail && ends) {node(a,alpha);node(b,alpha);}
  }
  function paint() {
    ctx.save();
    ctx.lineCap='round';
    if(arcs.length) paintArcs(ctx,tint,arcs);
    // Dense spaces already supply a distance fade. Paint narrow bands
    // far to near. A dark border separates near edges from the ones behind
    // them without cutting gaps between samples of the same curved edge.
    const keys=[...edges.keys()].sort((a,b)=>a-b);
    for(let i=0;i<keys.length;) {
      const end=Math.ceil(Math.max(0,keys[i])/8)*8;
      let j=i;
      while(j<keys.length && keys[j]<=end) j++;
      if(end>16) {
        ctx.lineCap='butt';
        ctx.strokeStyle='#080e23';
        ctx.globalAlpha=.68*(end-12)/52;
        ctx.lineWidth=3.5+end/20;
        for(let k=i;k<j;k++) ctx.stroke(edges.get(keys[k]));
      }
      ctx.lineCap='round';
      ctx.strokeStyle=tint;
      for(;i<j;i++) {
        const key=keys[i],alpha=Math.abs(key)/64;
        ctx.globalAlpha=key<0 ? alpha : alpha*(.66+.34*alpha);
        ctx.lineWidth=key<0 ? .9 : .85+1.95*alpha;
        ctx.stroke(edges.get(key));
      }
    }
    for(const {x,y,alpha} of vertices.values()) {
      const r=1.2+3.7*alpha;
      for(const [color,factor,opacity] of [[tint,2.1,.12],[tint,1,1.3],['#f5fcff',.55,1.5]]) {
        ctx.fillStyle=color;
        ctx.globalAlpha=Math.min(1,opacity*alpha);
        ctx.beginPath();
        ctx.arc(x,y,r*factor,0,Math.PI*2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  return {edge,node,paint,lens};
}

export function paintSpace(ctx,lens,tint,band=lens.cy) {
  const {width:w,height:h,cx,cy}=lens;
  ctx.fillStyle='#060b1e';
  ctx.fillRect(0,0,w,h);
  glow(ctx,cx,cy,w*.85,h*.86,[[0,'#202e5b'],[.7,'#121934a6'],[1,'#0e122700']]);
  glow(ctx,w*.37,band,w*.88,h*.56,[[0,tint+'31'],[.56,tint+'12'],[1,tint+'00']]);
  glow(ctx,w*.87,h*.05,w*.67,h*.66,[[0,'#59459c47'],[1,'#3a266000']]);
  const rand=randomStream(902);
  ctx.fillStyle='#c0d8ff';
  for(let i=0;i<w*h/3100;i++) {
    ctx.globalAlpha=.13+.33*rand();
    const s=.45+rand();
    ctx.fillRect(rand()*w,rand()*h,s,s);
  }
  ctx.globalAlpha=1;
}
export function paintVolume(ctx,pose,lens,cells,settings,compare) {
  paintSpace(ctx,lens,cells.tint);
  if(!settings.grid) return;
  const wire=wireframe(ctx,lens,cells.tint);
  if(settings.cubeGuide && cells.subdivided) cells.subdivided(pose,wire,settings.details,settings.viewDepth);
  else cells.draw(pose,wire,settings.details,settings.viewDepth);
  wire.paint();
  if(compare) {
    ctx.fillStyle='#060b1e63';
    ctx.fillRect(0,0,lens.width,lens.height);
  }
}
