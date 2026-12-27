import {clamp} from '../../core/vector.js';

import {glow,randomStream} from '../../render/film.js';

/** A sparse backdrop at infinity. Turning the camera rotates the sky. */
function makeStars() {
  const rand = randomStream(1528);
  return Array.from({length: 6100}, () => {
    const theta = rand()*Math.PI*2, z = rand()*2-1;
    const radius = Math.sqrt(1-z*z);
    const brightness = rand()**4;
    return {
      vector: [radius*Math.sin(theta),radius*Math.cos(theta),z],
      size: .4+1.35*brightness, alpha: .19+.68*rand(),
      color: rand() > .35 ? '#ceddff' : '#98baff',
    };
  });
}
const stars = makeStars();

function lightMap() {
  const tile = document.createElement('canvas');
  tile.width=960;
  tile.height=512;
  const ctx=tile.getContext('2d',{alpha:false});
  const w=tile.width/2, f=300, horizon=216, side=1;
  ctx.translate(w/2,0);
  const atmosphere = ctx.createLinearGradient(0, horizon-side*.64*f, 0, horizon+side*.88*f);
  for (const [t,color] of [
    [0,'#060a16'], [.19,'#090f21'], [.31,'#101831'], [.393,'#182550'],
    [.423,'#1b2b5b'], [.465,'#151f43'], [.562,'#0d1730'], [.71,'#0b1329'], [1,'#060b18']
  ]) atmosphere.addColorStop(t,color);
  ctx.fillStyle=atmosphere;
  ctx.fillRect(-w/2,0,2*w,tile.height);
  ctx.globalCompositeOperation = 'lighter';
  // Wide, overlapping bands of light give the grid a soft vanishing point.
  const shift = 0;
  glow(ctx,w*(.45-shift),horizon,.6*w,f*.36,[[0,'#132f60'],[.46,'#0a1c42'],[1,'#02081700']]);
  glow(ctx,w*(.72-shift),horizon-.005*f,.44*w,f*.265,[[0,'#281552'],[.4,'#1b0c39a0'],[1,'#13092500']]);
  glow(ctx,w*(.27-shift),horizon,.42*w,f*.18,[[0,'#022344'],[1,'#00183600']]);
  glow(ctx,w*(.46-shift),horizon,w*.62,f*.066,[[0,'#28395494'],[.3,'#212f4f6b'],[1,'#06112c00']]);
  return tile;
}
let light;
export function paintSky(ctx, pose, basis, lens) {
  const {width:w, height:h, f, cy} = lens;
  const horizon = clamp(cy+Math.tan(pose.pitch)*f,-2*f,h+2*f);
  const side = pose.position[2] >= 0 ? 1 : -1;
  const shift = Math.sin(pose.heading-.36)*.3;
  light ??= lightMap();
  ctx.save();
  ctx.translate(0,horizon);
  ctx.scale(1,side);
  ctx.fillStyle='#060a16';
  ctx.fillRect(0,-h-2*f,w,h+2*f);
  ctx.fillStyle='#060b18';
  ctx.fillRect(0,0,w,h+2*f);
  ctx.drawImage(light,(-.5-shift)*w,-.72*f,2*w,512*f/300);
  ctx.restore();
  for (const star of stars) {
    const point = lens.project(basis.local(star.vector));
    if (!point || !lens.contains(point)) continue;
    const altitude = (horizon-point.y)*side/f;
    if (altitude <= 0) continue;
    ctx.globalAlpha = star.alpha * Math.min(1,altitude*8);
    ctx.fillStyle = star.color;
    const {size} = star;
    ctx.fillRect(point.x-size/2,point.y-size/2,size,size);
    if(size>1.65) {
      ctx.globalAlpha *= .23;
      ctx.fillRect(point.x-.45,point.y-2.7,.9,5.4);
      ctx.fillRect(point.x-2.7,point.y-.45,5.4,.9);
    }
  }
  ctx.globalAlpha = 1;
}
