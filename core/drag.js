import {add,dot,scale,cross} from './vector.js';
import {reframe} from './orientation.js';

const axes=[[1,0,0],[0,1,0],[0,0,1]];

// The new pixel looks along b in the new camera. It must see the
// direction a that was under the pointer at the start. Rodrigues'
// formula gives the shortest rotation carrying b to a. Both rays point
// through the front of the lens, so they cannot be antipodal.
function align(b,a) {
  const k=cross(b,a),denominator=1+dot(b,a);
  return axes.map(e=>{
    const d=cross(k,e);
    return add(add(e,d),scale(cross(k,d),1/denominator));
  });
}

export function dragPose(model,pose,a,b) {
  if(a.every((v,i)=>v===b[i])) return pose;
  return (model.reframe ?? reframe)(pose,align(b,a));
}

// Always measure from the same press, independent of pointer event rate.
// If flight, a lens change or another control intervenes, continue from
// the last pixel in the current view instead of undoing that motion.
export function dragView(gesture,model,pose,lens,x,y,initialLens=lens) {
  let anchor=gesture.anchor;
  if(!anchor || anchor.last!==pose || anchor.model!==model || anchor.lens!==lens) {
    anchor=gesture.anchor={model,pose,lens,ray:initialLens.ray(gesture.x,gesture.y)};
  }
  anchor.last=dragPose(model,anchor.pose,anchor.ray,lens.ray(x,y));
  return anchor.last;
}
