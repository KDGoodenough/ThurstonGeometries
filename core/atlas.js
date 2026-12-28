// A camera or saved point consists of a local position and the address of
// the coordinate chart it belongs to. No address means the initial chart.
// Chart changes are tiling symmetries, so copies can always be generated
// directly from the saved seed. Only the original needs a change of basis.
const cache=new WeakMap();
export function locate(model,point,address) {
  if(point.address===address) return point.position;
  const last=cache.get(point);
  if(last && last.address===address) return last.position;
  const position=model.travel.locate(point.position,point.address,address);
  cache.set(point,{address,position});
  return position;
}

export function markerImages(model,pose,point,position=locate(model,point,pose.address)) {
  if(model.travel?.remoteImage && (!position || !model.pointValid(position))) {
    const remote=model.travel.remoteImage(pose,point);
    if(remote) return [remote];
  }
  return position ? model.images(pose,position) : [];
}

function inChart(pose,address) {
  if(pose.address===address) return pose;
  return {...pose,address};
}

function recenter(model,pose,address) {
  const change=model.travel?.recenter(pose,address);
  return change ? inChart(change.pose,change.address) : inChart(pose,address);
}

// Bound the length of a single numerical step, including large wheel
// events. Apply the same local velocity to the transported frame.
export function fly(model,pose,{right=0,lift=0,forward=0}) {
  const n=Math.ceil(Math.hypot(right,lift,forward)/6);
  if(!n || !Number.isFinite(n)) return pose;
  const step={right:right/n,lift:lift/n,forward:forward/n};
  for(let i=0;i<n;i++) {
    const next=model.move(pose,step);
    if(next===pose) return pose;
    pose=recenter(model,next,pose.address);
  }
  return pose;
}

// Keep turns and animations within one chart. A distant original can
// always be visited directly using the chart saved with the point.
export function focusPoint(model,pose,point) {
  const p=locate(model,point,pose.address);
  if(p && (model.pointValid(p) || (point.copy && point.address===pose.address))) {
    const target=model.focus(pose,p);
    return recenter(model,target,pose.address);
  }
  return recenter(model,model.focus(model.home(),point.position),point.address);
}

export function interpolate(model,start,end,t) {
  if(t>=1 || start.address!==end.address) return end;
  return inChart(model.mix(start,end,t),start.address);
}
