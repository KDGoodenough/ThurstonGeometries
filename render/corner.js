/** The camera looks along the surface normal at a tile vertex. The local
 * projection is conformal there, so screen angles equal the tile angles. */
export function paintCorner(ctx,lens,angle,volume=false,alternate=false) {
  const size=Math.min(lens.width,lens.height);
  const radius=Math.max(42,Math.min(83,.105*size));
  const half=angle*Math.PI/360;
  const center=alternate ? -Math.PI/4 : -Math.PI/2;
  const start=center-half,end=center+half;
  ctx.save();
  ctx.translate(lens.cx,lens.cy);
  if(volume) {
    // The projected incident faces are radial. Highlight their directions
    // even when the cell vertices lie outside the current field of view.
    const length=radius*3.4;
    const fade=ctx.createRadialGradient(0,0,0,0,0,length);
    fade.addColorStop(0,'#b4fff5');
    fade.addColorStop(.45,'#7ff8e4e6');
    fade.addColorStop(1,'#7ff8e400');
    ctx.strokeStyle=fade;
    ctx.lineWidth=2.8;
    ctx.beginPath();
    for(let i=0;i<360/angle;i++){
      const a=start+2*i*half;
      ctx.moveTo(0,0);
      ctx.lineTo(length*Math.cos(a),length*Math.sin(a));
    }
    ctx.stroke();
    ctx.fillStyle='#b8fff0';
    for(let i=0;i<360/angle;i++){
      const a=start+2*i*half;
      ctx.beginPath();
      ctx.arc(radius*Math.cos(a),radius*Math.sin(a),3.7,0,Math.PI*2);
      ctx.fill();
    }
  }
  ctx.beginPath();
  ctx.moveTo(0,0);
  ctx.arc(0,0,radius,start,end);
  ctx.closePath();
  ctx.fillStyle='#73f8e71e';
  ctx.fill();
  ctx.strokeStyle='#7ff8e4';
  ctx.lineWidth=1.7;
  ctx.beginPath();
  ctx.arc(0,0,radius,start,end);
  ctx.stroke();
  ctx.fillStyle='#adfff1';
  ctx.font='600 '+(size<550 ? 14 : 16)+'px system-ui, sans-serif';
  ctx.textAlign='center';
  ctx.shadowColor='#080c22';
  ctx.shadowBlur=6;
  ctx.fillText(angle+'°',Math.cos(center)*(radius+24),Math.sin(center)*(radius+19)+5);
  ctx.restore();
}
