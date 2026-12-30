import {clipSegment} from '../render/clip.js';

// Each slice is a set of positions along the same emitted rays at a known
// distance. Only cache interior knots, so a change of time, length or speed
// cannot leave a future path on the screen. Camera vectors are valid only
// for the pose and the visible set of emitting cells that produced them.
export function trailRenderer(space,vectors,origin,model,shortOnly=true) {
  const primary=origin ? vectors.length : 0;
  let previousPose,previousCopies;
  const knots=new Map();
  const straight=model.id==='euclidean-v1' || model.k===-1;
  const weight=model.k===-1 ? d=>Math.sinh(d/model.R) : d=>d;
  const buffers=[[],[]];
  const mayJump=['sphere-line-v1','nil-v1','sl2-cover-v1'].includes(model.id);

  function projectSlice(distance,project,copies,total) {
    const result=new Array(total);
    let at=0;
    if(distance===0) {
      // All rays of a given source share one initial position.
      const zero=space.ray(vectors[0],0);
      if(origin) result.fill(project(origin(zero)),0,primary);
      at=primary;
      if(copies) for(const c of copies) {
        if(c.n) result.fill(project(c.p),at,at+c.n);
        at+=c.n;
      }
      return result;
    }
    const rays=vectors.map(d=>space.ray(d,distance));
    if(origin) for(const ray of rays) result[at++]=project(origin(ray));
    if(copies) for(const c of copies) {
      for(let j=0;j<c.n;j++) result[at++]=project(c.emit(rays[j]));
    }
    return result;
  }

  return function draw(ctx,lens,pose,copies,radius,length,heads,project,color) {
    if(pose!==previousPose || copies!==previousCopies) {
      knots.clear();
      previousPose=pose;
      previousCopies=copies;
    }
    const start=Math.max(0,radius-length),span=radius-start;
    if(span<=0) return;
    const secondary=model.k===1 && (!copies || !shortOnly);
    const xMax=lens.cx/lens.f,yMax=lens.cy/lens.f;
    const scale=primary>1024 ? .67 : primary>512 ? .82 : 1;
    ctx.strokeStyle=color;
    ctx.lineCap='round';

    // Both endpoints of a segment are projected from the same camera.
    // Cull complete misses cheaply, and clip near the eye before dividing.
    function segment(a,b,dr,reverse) {
      if(!a || !b) return;
      const sign=reverse ? -1 : 1;
      const az=sign*a[2],bz=sign*b[2];
      if(az<=0 && bz<=0) return;
      const ax=sign*a[0],ay=sign*a[1],bx=sign*b[0],by=sign*b[1];
      if((ax>az*xMax && bx>bz*xMax) || (ax< -az*xMax && bx< -bz*xMax) ||
         (ay>az*yMax && by>bz*yMax) || (ay< -az*yMax && by< -bz*yMax)) return;
      // Do not bridge a discontinuity when the chosen viewing geodesic
      // switches branches, for instance across a spherical antipode.
      if(mayJump && (ax-bx)**2+(ay-by)**2+(az-bz)**2>Math.max(16*dr*dr,.32*(ax*ax+ay*ay+az*az))) return;
      if(az<.001 || bz<.001) {
        const part=clipSegment(lens,[ax,ay,az],[bx,by,bz],.001);
        if(!part) return;
        const u=lens.project(part[0]),v=lens.project(part[1]);
        ctx.moveTo(u.x,u.y);ctx.lineTo(v.x,v.y);
      } else {
        ctx.moveTo(lens.cx+lens.f*ax/az,lens.cy-lens.f*ay/az);
        ctx.lineTo(lens.cx+lens.f*bx/bz,lens.cy-lens.f*by/bz);
      }
    }

    let previous=heads,from=radius;
    function strip(to,positions) {
      const t=((from+to)/2-start)/span;
      function batch(first,end,reverse,opacity,width) {
        ctx.globalAlpha=opacity;
        ctx.lineWidth=width;
        ctx.beginPath();
        for(let i=first;i<end;i++) segment(previous[i],positions[i],from-to,reverse);
        ctx.stroke();
      }
      if(heads.length>primary) batch(primary,heads.length,false,.025+.18*t*t,.86);
      if(secondary) batch(0,heads.length,true,.04+.18*t,1);
      if(primary) batch(0,primary,false,scale*(.085+.74*t**1.5),1.05+.6*t);
      previous=positions;
      from=to;
    }
    // E³ and H³ geodesics project to straight lines. Before perspective
    // division the point at distance d is exactly a*source + b*head, with
    // sinh weights on the hyperboloid. A fixed number of opacity bands
    // suffices even for full paths. Reuse two buffers as we step backward.
    if(straight) {
      if(!knots.has(0)) knots.set(0,projectSlice(0,project,copies,heads.length));
      const centers=knots.get(0),den=weight(radius),bands=8;
      for(let j=1;j<=bands;j++) {
        const d=j===bands ? start : radius-span*j/bands;
        if(!d) {strip(0,centers);break;}
        const a=weight(radius-d)/den,b=weight(d)/den;
        const row=buffers[j%2];
        for(let i=0;i<heads.length;i++) {
          const p=centers[i],q=heads[i],v=row[i]??=[0,0,0];
          v[0]=a*p[0]+b*q[0];
          v[1]=a*p[1]+b*q[1];
          v[2]=a*p[2]+b*q[2];
        }
        strip(d,row);
      }
      return;
    }
    // A fixed distance grid lets consecutive animation frames share almost
    // all samples. The moving head and the precise end of the tail are exact.
    const step=span<=1 ? .125 : span<=4 || heads.length<256 ? .5 : span<=16 ? 1 : 2;
    const used=new Set();
    for(let i=Math.ceil(radius/step)-1;i*step>start;i--) {
      const d=i*step;
      used.add(d);
      if(!knots.has(d)) knots.set(d,projectSlice(d,project,copies,heads.length));
      strip(d,knots.get(d));
    }
    const tail=knots.get(start) ?? projectSlice(start,project,copies,heads.length);
    if(start===0) {knots.set(0,tail);used.add(0);}
    strip(start,tail);
    for(const key of knots.keys()) if(!used.has(key)) knots.delete(key);
  };
}
