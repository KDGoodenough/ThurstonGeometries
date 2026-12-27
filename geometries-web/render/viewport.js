import {prepareFigures} from './figures.js';
import {hasFigure} from '../geometry/figures.js';
import {paintVolume} from './wire.js';
import {paintCorner} from './corner.js';
import {Lens} from '../core/lens.js';
import {visibleMarkers,paintMarker,paintCopy} from './markers.js';

function configure(canvas,w,h,dpr) {
  canvas.width=Math.round(w*dpr);
  canvas.height=Math.round(h*dpr);
  const ctx=canvas.getContext('2d');
  ctx.setTransform(dpr,0,0,dpr,0,0);
  return ctx;
}

/** Geometry-specific scenery, shared point overlay, and small orientation widget.
 * Only repaint the scenery when the view changes. Pointer hover is cheap.
 */
export class Viewport {
  constructor(model,environment,canvas,backdrop,gizmo,overlay) {
    Object.assign(this,{model,environment,canvas,backdrop,gizmo,overlay});
    this.markers=[];
  }
  resize(fov) {
    const w=this.canvas.clientWidth, h=this.canvas.clientHeight;
    const dpr=Math.min(window.devicePixelRatio || 1,2);
    this.lens=new Lens(w,h,fov,this.environment.fitWidth);
    this.ctx=configure(this.canvas,w,h,dpr);
    this.bg=configure(this.backdrop,w,h,dpr);
    this.environment.overlay?.(configure(this.overlay,w,h,dpr),this.lens);
    this.mini=configure(this.gizmo,108,108,dpr);
    this.invalidate();
  }
  invalidate() { this.dirty=true; }
  updateMarkers(pose,points,depth=1) {
    if(!this.dirty && this.lastPoints===points && this.lastPose===pose && this.lastDepth===depth) return;
    this.lastPoints=points;
    this.lastDepth=depth;
    this.lastPose=pose;
    this.markers=visibleMarkers(this.model,pose,this.lens,points,this.repeat,depth);
  }
  pick(x,y,margin=7,copies=true) {
    return this.markers.findLast(m=>{
      if(m.point.copy && (!copies || m.opacity<.13)) return false;
      const hit=m.point.copy ? m.radius+margin*.72 : Math.max(14,m.radius+margin);
      return Math.hypot(m.x-x,m.y-y)<=hit;
    })?.point;
  }
  draw(pose,points,settings,hover,ghost,cornerAngle,alternate,experiment) {
    const {lens,ctx,environment}=this;
    if(this.dirty) {
      if(this.cells) paintVolume(this.bg,pose,lens,this.cells,settings,!!cornerAngle);
      else environment.background(this.bg,pose,lens,settings);
      this.figure=null;
      if(settings.fill && hasFigure(this.model,points)) {
        this.figure=prepareFigures(this.bg,this.model,pose,lens,this.repeat,settings.viewDepth,settings.opacity);
      }
      this.mini.clearRect(0,0,108,108);
      environment.compass?.(this.mini,pose);
      this.dirty=false;
    }
    ctx.clearRect(0,0,lens.width,lens.height);
    if(settings.guides && !this.cells) environment.guides?.(ctx,pose,lens,points,ghost);
    if(cornerAngle) paintCorner(ctx,lens,cornerAngle,!!this.cells,alternate);
    const activeLab=experiment?.active;
    if(activeLab) {
      ctx.save();
      ctx.fillStyle='rgba(4,9,24,.24)';
      ctx.fillRect(0,0,lens.width,lens.height);
      ctx.restore();
    }
    let figure=this.figure;
    for(const m of this.markers) {
      const selected=hover?.id===m.point.id,labels=settings.labels || activeLab;
      if(m.point.copy) {
        const active=selected && hover.copy && this.repeat.isSource(hover.position,m.point.position);
        paintCopy(ctx,m,{labels,selected,active,muted:(hover || activeLab) && !selected});
      } else {
        if(figure) {figure(ctx);figure=null;}
        paintMarker(ctx,m,{labels,selected});
      }
    }
    figure?.(ctx);
    if(activeLab) experiment.draw(ctx,lens,pose,this.markers,Boolean(this.repeat),settings.viewDepth);
    if(ghost) for(const m of visibleMarkers(this.model,pose,lens,[ghost])) paintMarker(ctx,m,{ghost:true});
  }
}
