// A great-circle segment projects to a straight line. Keep the fourth
// component (cosine of angular distance) through projection. Dividing by
// camera-forward makes this quantity linear along the screen segment.
export function projectedArc(lens,a,b,shade,detail) {
  const p=lens.project(a),q=lens.project(b);
  const x=p.x,y=p.y,dx=q.x-x,dy=q.y-y;
  const w=a[3]/a[2],dw=b[3]/b[2]-w;
  function distance(t) {
    const u=(x+t*dx-lens.cx)/lens.f,v=(y+t*dy-lens.cy)/lens.f;
    return Math.atan2(Math.hypot(u,v,1),w+t*dw);
  }
  return {x,y,dx,dy,w,dw,distance,shade,detail,gaps:[]};
}

// At a crossing both rays have the same screen direction. The larger w/z
// wins, even on the far hemisphere. Leave a short break in the more distant
// stroke. Actual junctions and the fine grid on a single face stay connected.
export function separateCrossing(a,b) {
  if(a.detail && b.detail) return;
  const det=a.dx*b.dy-a.dy*b.dx;
  if(Math.abs(det)<1e-6) return;
  const x=b.x-a.x,y=b.y-a.y;
  const t=(x*b.dy-y*b.dx)/det,s=(x*a.dy-y*a.dx)/det;
  if(t<=0 || t>=1 || s<=0 || s>=1) return;
  const diff=(a.w+t*a.dw)-(b.w+s*b.dw);
  if(Math.abs(diff)<1e-6) return;
  const [front,back,u,v]=diff>0 ? [a,b,t,s] : [b,a,s,t];
  if(front.detail) return;
  const contrast=front.shade(front.distance(u),false);
  if(contrast<.09) return;
  const gap=(2.4+3.6*contrast)/Math.hypot(back.dx,back.dy);
  back.gaps.push([Math.max(0,v-gap),Math.min(1,v+gap)]);
}

export function paintArcs(ctx,tint,arcs) {
  // Compare main edges and interior lines to the
  // visible lines, avoiding a quadratic pass through all the face grids.
  const main=arcs.filter(a=>!a.detail),fine=arcs.filter(a=>a.detail);
  for(const [i,a] of main.entries()) {
    for(let j=0;j<i;j++) separateCrossing(a,main[j]);
    for(const b of fine) separateCrossing(a,b);
  }
  for(const a of arcs.sort((a,b)=>b.distance(.5)-a.distance(.5))) {
    const {x,y,dx,dy,distance,shade,detail,gaps}=a;
    const gradient=ctx.createLinearGradient(x,y,x+dx,y+dy);
    for(let i=0;i<=8;i++) {
      const alpha=shade(distance(i/8),detail);
      gradient.addColorStop(i/8,tint+Math.round(255*alpha).toString(16).padStart(2,'0'));
    }
    ctx.beginPath();
    let start=0;
    for(const [lo,hi] of gaps.sort((a,b)=>a[0]-b[0])) {
      if(lo>start) {
        ctx.moveTo(x+dx*start,y+dy*start);
        ctx.lineTo(x+dx*lo,y+dy*lo);
      }
      start=Math.max(start,hi);
    }
    if(start<1) {
      ctx.moveTo(x+dx*start,y+dy*start);
      ctx.lineTo(x+dx,y+dy);
    }
    const intensity=shade(distance(.5),detail);
    ctx.strokeStyle=gradient;
    ctx.globalAlpha=1;
    ctx.lineWidth=detail ? .95 : 1+2.3*intensity;
    ctx.stroke();
    if(!detail) {
      ctx.lineWidth+=5;
      ctx.globalAlpha=.12*intensity;
      ctx.stroke();
    }
  }
}
