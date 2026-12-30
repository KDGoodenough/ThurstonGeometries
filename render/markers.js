import {locate,markerImages} from '../core/atlas.js';
import {palette} from './palette.js';
import {pointName} from '../core/points.js';
import {radiusFor} from '../geometry/depth.js';
import {clamp} from '../core/vector.js';

// Keep real points as the topmost, full-size targets. A repeated mark
// carries its own world position for picking, plus the same source ID.
// In the quaternion orbit each long ray coincides with the shorter ray
// to the antipodal copy. Paint only the shortest image in repeat mode.
export function visibleMarkers(model,pose,lens,points,rule=null,depth=1) {
  const sources=[],copies=[];
  const nearby=rule?.prepare(pose.position,depth,{pose,lens});
  const reach=rule && radiusFor(rule,depth);
  const previousReach=rule && radiusFor(rule,2);
  const fadeWidth=rule && Math.min(reach/3.1,rule.fadeWidth?.(depth) ?? Infinity);
  function project(source,position,copy) {
    const images=copy ? model.images(pose,position) : markerImages(model,pose,source,position);
    for(const {direction,distance,spread=distance,long=false} of images) {
      if(rule?.shortOnly && long) continue;
      const p=lens.project(direction);
      if(!p || !lens.contains(p,copy ? 20 : 80)) continue;
      if(!copy) {
        const radius=clamp(.174*lens.f/spread,7,34);
        sources.push({...p,radius,point:source,distance,long});
        continue;
      }
      const fraction=distance/reach;
      // Distant cells can outnumber foreground cells by orders of magnitude.
      // Let distant dots shrink to pinpoints instead of blanketing the grid.
      const far=Math.min(1,previousReach/distance);
      const fade=Number.isFinite(reach) ? clamp((reach-distance)/fadeWidth,0,1) : 1;
      const style=rule.copyStyle?.(distance);
      const opacity=(style?.opacity ?? 1)*fade*(.92-.28*fraction)*far**1.65*
        (rule.detailOpacity?.(position) ?? 1);
      if(opacity<.02 || distance<1e-6) continue;
      const radius=Math.max(1,clamp(.105*lens.f/spread,2.4*far,11)*(style?.scale ?? 1));
      copies.push({...p,point:{id:source.id,color:source.color,position,copy:true,address:pose.address},
                   distance,radius,opacity,long});
    }
  }
  for(const source of points) {
    const original=locate(model,source,pose.address);
    project(source,original,false);
    if(!nearby) continue;
    for(const position of nearby(source.position)) {
      if(!original || !rule.isSource(original,position)) project(source,position,true);
    }
  }
  const farFirst=(a,b)=>b.distance-a.distance;
  return copies.sort(farFirst).concat(sources.sort(farFirst));
}

// Reuse a tiny radial sprite per color rather than constructing gradients
// for every repeated dot on every animation frame.
const sprites=new Map();
function sprite(color) {
  if(sprites.has(color)) return sprites.get(color);
  const target=document.createElement('canvas');
  target.width=target.height=128;
  const ctx=target.getContext('2d');
  const {base,light,dark}=palette[color];
  const grad=ctx.createRadialGradient(64,64,0,64,64,64);
  for(const [t,col] of [[0,'#ffffff'],[.065,light],[.17,base],[.24,dark],
                       [.25,light],[.265,base+'77'],[.44,base+'34'],[1,base+'00']]) {
    grad.addColorStop(t,col);
  }
  ctx.fillStyle=grad;
  ctx.fillRect(0,0,128,128);
  sprites.set(color,target);
  return target;
}
export function paintCopy(ctx,marker,{selected,active,labels,muted}) {
  const {x,y,radius,point,opacity}=marker;
  const r=radius*(active ? 1.27 : 1);
  ctx.save();
  ctx.globalAlpha=active ? 1 : muted ? opacity*.3 : selected ? Math.min(1,opacity*1.6) : opacity;
  ctx.drawImage(sprite(point.color),x-4*r,y-4*r,8*r,8*r);
  if(selected) {
    ctx.strokeStyle=palette[point.color].light;
    ctx.lineWidth=active ? 1.6 : .9;
    ctx.beginPath();
    ctx.arc(x,y,r+(active?5:3),0,Math.PI*2);
    ctx.stroke();
  }
  if(active && labels) {
    ctx.fillStyle=palette[point.color].light;
    ctx.shadowColor='#080c22';ctx.shadowBlur=6;
    ctx.font='600 14px system-ui, sans-serif';
    ctx.fillText('Copy of '+pointName(point.id),x+r+9,y-r-5);
  }
  ctx.restore();
}

export function paintMarker(ctx,marker,{selected,labels,ghost}) {
  const {x,y,radius:r,point}=marker;
  const {base,light,dark}=palette[point.color];
  ctx.save();
  ctx.translate(x,y);
  const halo=ctx.createRadialGradient(0,0,0,0,0,r*5.8);
  halo.addColorStop(0,base+'d0');
  halo.addColorStop(.15,base+'81');
  halo.addColorStop(.29,base+'39');
  halo.addColorStop(.55,base+'10');
  halo.addColorStop(1,base+'00');
  ctx.globalCompositeOperation='lighter';
  ctx.fillStyle=halo;
  ctx.fillRect(-6*r,-6*r,12*r,12*r);
  ctx.globalCompositeOperation='source-over';
  const bead=ctx.createRadialGradient(-r*.31,-r*.42,.01,0,0,r);
  bead.addColorStop(0,'#ffffff');
  bead.addColorStop(.22,light);
  bead.addColorStop(.53,base);
  bead.addColorStop(.89,dark);
  bead.addColorStop(1,base);
  ctx.fillStyle=bead;
  ctx.beginPath();
  ctx.arc(0,0,r,0,Math.PI*2);
  if(ghost) ctx.globalAlpha=.52;
  ctx.fill();
  ctx.strokeStyle=light;
  ctx.lineWidth=.85;
  ctx.stroke();
  if(marker.long) {
    ctx.beginPath();
    ctx.setLineDash([2,3]);
    ctx.strokeStyle=light;
    ctx.lineWidth=1.3;
    ctx.arc(0,0,r+4,0,Math.PI*2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if(selected || ghost) {
    ctx.beginPath();
    ctx.arc(0,0,r+(marker.long ? 8 : 5),0,Math.PI*2);
    ctx.lineWidth=1.5;
    if(ghost) ctx.setLineDash([3,3]);
    ctx.stroke();
  }
  if(labels && !ghost) {
    ctx.font='600 15px system-ui, sans-serif';
    ctx.textBaseline='middle';
    ctx.shadowColor='#080c22';
    ctx.shadowBlur=6;
    ctx.fillStyle=light;
    ctx.fillText(pointName(point.id),r+7,-r-3);
  }
  ctx.restore();
}
