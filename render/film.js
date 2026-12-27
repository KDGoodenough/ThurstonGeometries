export function randomStream(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function glow(ctx,x,y,w,h,stops) {
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(w,h);
  const fill = ctx.createRadialGradient(0,0,0,0,0,1);
  stops.forEach(([p,color]) => fill.addColorStop(p,color));
  ctx.fillStyle = fill;
  ctx.fillRect(-1,-1,2,2);
  ctx.restore();
}

// The vignette and film grain stay fixed relative to the lens.
export function finishBackground(ctx,lens) {
  const {width:w,height:h,cx,cy}=lens;
  glow(ctx,cx,cy,w*.78,h*.8,[[0,'#01040c00'],[.4,'#01040c00'],[.85,'#02051065'],[1,'#020510b5']]);
  const film=document.createElement('canvas');
  film.width=film.height=192;
  const fctx=film.getContext('2d');
  const data=fctx.createImageData(192,192);
  const rand=randomStream(2460);
  for(let i=0;i<data.data.length;i+=4) data.data.set([220,230,255,rand()*6],i);
  fctx.putImageData(data,0,0);
  ctx.fillStyle=ctx.createPattern(film,'repeat');
  ctx.globalAlpha=.6;
  ctx.fillRect(0,0,w,h);
  ctx.globalAlpha=1;
}
