import {depthFor,nearDepth} from './scene.js';
import {isLie,fieldView} from './field.js';

function createWorker() {
  return new Worker(new URL('./distance-worker.js',import.meta.url),{type:'module'});
}

// Request one widened view at a time. Never queue frames from old head
// poses. On receipt, the latest pose drives both eyes immediately.
export class Background {
  constructor(create=createWorker) {
    this.reset();
    try {
      this.worker=create();
      this.worker.onmessage=({data})=>{
        const job=this.job;
        this.job=null;
        if(job?.scene===this.scene) this.field={origin:job.origin,data};
      };
      this.worker.onerror=()=>this.dispose();
    } catch {this.dispose();}
  }
  dispose() {
    this.worker?.terminate();
    this.worker=null;
    this.reset();
  }
  reset() {
    this.scene=null;
    this.field=null;
    this.time=-Infinity;
  }
  prepare(state,head,view,viewport,now) {
    const {entry,active,repeating,points,settings:{grid}}=state;
    const depth=depthFor(state);
    // Spherical grids are bounded and already cheap to draw directly.
    // The single-file offline version may not allow module workers.
    if(!this.worker || active==='spherical' || depth<=nearDepth(state) || (!grid && !repeating)) {
      this.reset();
      return null;
    }
    const scene=this.scene;
    if(!scene || entry!==scene.entry || grid!==scene.grid || depth!==scene.depth ||
      head.address!==scene.address || repeating!==scene.repeating || points!==scene.points) {
      this.reset();
      this.scene={entry,grid,depth,address:head.address,repeating,points};
    }
    if(now-this.time<32) return this;
    this.time=now;
    const model=entry.model;
    if(this.field) {
      const {origin}=this.field;
      const d=model.images(origin,head.position)[0]?.distance ?? 0;
      // The Lie-space derivative is local. Discard distant samples after
      // an abrupt camera change instead of extrapolating across a room.
      const forward=model.pointAt(head,[0,0,1],5);
      const alignment=model.images(origin,forward)[0]?.direction[2] ?? -1;
      // A quick look over the shoulder can outrun the widened view.
      // Show live nearby cells while the next snapshot catches up.
      if(d>(isLie(active)?1.8:5) || alignment<.9) this.field=null;
      else if(d<(isLie(active) ? .045 : .18) && alignment>.99) return this;
    }
    if(this.job) return this;
    const m=view.projectionMatrix,f=viewport.height*m[5]*.5;
    const sx=(1+Math.abs(m[8]))/m[0],sy=(1+Math.abs(m[9]))/m[5];
    const lens={f,cx:f*(sx+.65),cy:f*(sy+.65)};
    this.job={scene:this.scene,origin:head};
    const request={active,grid,depth,repeating,pose:head,lens};
    if(points!==this.points) request.points=points;
    this.points=points;
    try {this.worker.postMessage(request);}
    catch {this.dispose();return null;}
    return this;
  }
  draw(renderer,state,eye,units) {
    if(!this.field) return false;
    const view=fieldView(state.active,state.entry.model,this.field.origin,eye,units);
    renderer.background(this.field.data,view);
    return true;
  }
}
