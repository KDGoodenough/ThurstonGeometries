import {clipSegment} from '../render/clip.js';
import {scale,clamp} from '../core/vector.js';

// Keep each vertex exactly, even when one side is much shorter than the
// others. The animation uses the actual geodesic, independent of this mesh.
export function samplePath(loop) {
  const knots=[0],samples=[{t:0,position:loop.sample(0).position}];
  let total=0;
  for(const length of loop.lengths) {
    const n=clamp(Math.ceil(length/.32),16,112);
    for(let i=1;i<=n;i++) {
      const t=(total+length*i/n)/loop.length;
      samples.push({t,position:loop.sample(t).position,step:length/n});
    }
    total+=length;
    knots.push(total/loop.length);
  }
  return {samples,knots};
}

function sight(model,pose,p) {
  const image=model.images(pose,p)[0];
  return image && !image.long && image.direction.every(Number.isFinite)
    ? scale(image.direction,image.distance) : null;
}

function pathLine(ctx,lens,points,limit,tip) {
  ctx.beginPath();
  for(let i=1;i<points.length;i++) {
    const a=points[i-1],b=points[i];
    const end=b.t<=limit ? b.v : tip;
    // At a cut locus the selected image can jump across the sky.
    if(a.v && end) {
      const shift=Math.hypot(...end.map((v,j)=>v-a.v[j]));
      if(shift<Math.max(3,b.step*4,Math.hypot(...a.v)*.7)) {
        const part=clipSegment(lens,a.v,end);
        if(part) {
          const [u,v]=part.map(p=>lens.project(p));
          ctx.moveTo(u.x,u.y);ctx.lineTo(v.x,v.y);
        }
      }
    }
    if(b.t>=limit) break;
  }
}

// Draw the differential of the visual projection on a tangent vector.
// Arrow length in pixels is a legibility aid. Only its direction carries
// information. The actual angle at the origin is measured in tangent space.
function paintArrow(ctx,lens,pose,model,at,index,initial) {
  const eye=sight(model,pose,at.position);
  if(!eye) return;
  const start=lens.project(eye);
  if(!start || !lens.contains(start,90)) return;
  const delta=clamp(Math.hypot(...eye)*.0004,.00001,.005);
  const a=sight(model,pose,at.arrow(delta,index));
  const b=sight(model,pose,at.arrow(-delta,index));
  const u=a && lens.project(a),v=b && lens.project(b);
  if(!u && !v) return;
  const dx=(u??start).x-(v??start).x,dy=(u??start).y-(v??start).y;
  const r=Math.hypot(dx,dy),size=clamp(lens.width*.074,40,73)*(initial ? 1.16 : 1);
  const ink=initial?'#91d2ff':'#ffce73';
  ctx.save();
  ctx.translate(start.x,start.y);
  ctx.strokeStyle=ink;
  ctx.fillStyle=ink;
  ctx.lineWidth=initial?2.7:3.6;
  ctx.lineJoin=ctx.lineCap='round';
  ctx.shadowColor='#030916';ctx.shadowBlur=5;
  if(r<.00001) {
    // Looking straight down a vector. Mark a tip or tail instead of
    // drawing an arbitrary direction in the image plane.
    ctx.beginPath();ctx.arc(0,0,initial?13:9,0,Math.PI*2);ctx.stroke();
    if(a && Math.hypot(...a)>Math.hypot(...eye)) {
      ctx.beginPath();ctx.moveTo(-4,-4);ctx.lineTo(4,4);
      ctx.moveTo(4,-4);ctx.lineTo(-4,4);ctx.stroke();
    } else {ctx.beginPath();ctx.arc(0,0,3,0,Math.PI*2);ctx.fill();}
  } else {
    ctx.rotate(Math.atan2(dy,dx));
    if(initial) ctx.setLineDash([6,5]);
    ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(size-7,0);ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();ctx.moveTo(size,0);ctx.lineTo(size-13,-6.8);
    ctx.lineTo(size-10,0);ctx.lineTo(size-13,6.8);ctx.closePath();ctx.fill();
    if(!initial) {
      ctx.beginPath();ctx.arc(0,0,5.4,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='#fff9dc';ctx.lineWidth=1.6;ctx.stroke();
    }
  }
  ctx.restore();
}

export function triangleTrace(entry,loop) {
  const {model}=entry,{samples,knots}=samplePath(loop);
  const start=loop.sample(0);
  let prior,mesh;
  function draw(ctx,lens,pose,t,index) {
    if(pose!==prior) {
      prior=pose;
      mesh=samples.map(p=>({t:p.t,step:p.step,v:sight(model,pose,p.position)}));
    }
    const current=loop.sample(t),tip=sight(model,pose,current.position);
    ctx.save();
    ctx.lineJoin=ctx.lineCap='round';
    pathLine(ctx,lens,mesh,1,null);
    ctx.strokeStyle='#03091c99';ctx.lineWidth=5;ctx.stroke();
    ctx.strokeStyle='#d9ecffda';ctx.lineWidth=1.9;ctx.setLineDash([5,6]);ctx.stroke();
    if(t>0) {
      ctx.setLineDash([]);pathLine(ctx,lens,mesh,t,tip);
      ctx.lineWidth=7;ctx.strokeStyle='#70efda35';ctx.stroke();
      ctx.lineWidth=2.65;ctx.strokeStyle='#86ffea';ctx.stroke();
    }
    ctx.restore();
    paintArrow(ctx,lens,pose,model,start,index,true);
    paintArrow(ctx,lens,pose,model,current,index,false);
  }
  return {draw,knots};
}
