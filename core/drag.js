import {add,sub,dot,scale,norm,clamp} from './vector.js';
import {rollFrame} from './roll.js';

const axes=[[1,0,0],[0,1,0],[0,0,1]];
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];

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

// In a space with a preferred vertical, try to keep the horizon level.
// Twisting around the grabbed ray leaves the pixel match exact. Choose
// the small twist that puts the camera's right axis back in the horizontal
// plane. Near the poles a level solution may flip or cease to exist, so
// smoothly give priority to the shortest rotation there.
function level(frame,ray,travel) {
  const right=frame[0],u=right[1],v=cross(ray,right)[1],w=ray[1]*dot(ray,right);
  // Height after a twist t is u cos t + v sin t + w (1 - cos t).
  // Solve the quadratic in tan(t/2), avoiding division at a pole.
  const discriminant=v*v+u*(u-2*w);
  if(v<=0) return frame;
  // Bound the slope *before* taking the square root. A vanishing
  // discriminant would otherwise cause a sudden spin near a pole.
  const floor=.5;
  const t=-2*Math.atan2(u,v+Math.sqrt(Math.max(discriminant,floor*floor)));
  const ease=Math.min(1,v/floor);
  const angle=clamp(t,-travel,travel)*ease*ease*(3-2*ease);
  const c=Math.cos(angle),s=Math.sin(angle);
  return frame.map(e=>add(add(scale(e,c),scale(cross(ray,e),s)),scale(ray,(1-c)*dot(ray,e))));
}

function upright(model,pose,rotation,a,b) {
  // Resolve vectors in the horizontal frame of the initial heading.
  const {world}=rollFrame(pose),c=Math.cos(pose.pitch),s=Math.sin(pose.pitch);
  function horizontal(v) {
    const [x,y,z]=world(v);
    return [x,c*y+s*z,c*z-s*y];
  }
  const [r,u,f]=level(rotation.map(horizontal),horizontal(a),norm(sub(a,b)));
  const h=Math.hypot(f[0],f[2]);
  const yaw=h<1e-12 ? Math.atan2(-r[2],r[0]) : Math.atan2(f[0],f[2]);
  const pitch=Math.atan2(f[1],h);
  const roll=h<1e-12 ? 0 : Math.atan2(r[1],u[1]);
  // Use the model's heading convention, including the transported right
  // vector on S² × R. The optical frame can pass exactly through a pole.
  return {...model.turn(pose,yaw,0),pitch,roll:Math.abs(roll)<1e-12 ? 0 : roll};
}

export function dragPose(model,pose,a,b) {
  if(a.every((v,i)=>v===b[i])) return pose;
  const rotation=align(b,a);
  if(!pose.frame) return upright(model,pose,rotation,a,b);
  // S³, H³ and Sol carry a full tangent frame along the flight. Its
  // vectors can have either three or four ambient coordinates.
  const [r,u,f]=pose.frame;
  const frame=rotation.map(([x,y,z])=>r.map((v,i)=>x*v+y*u[i]+z*f[i]));
  return {...pose,frame};
}

// Arrow keys and the look stick keep turning toward screen right and up
// even after a drag through a pole. Retain the usual controls when level.
export function steer(model,pose,yaw,pitch) {
  if(!pose.roll) return model.turn(pose,yaw,pitch);
  const c=Math.cos(pitch);
  return dragPose(model,pose,[Math.sin(yaw)*c,Math.sin(pitch),Math.cos(yaw)*c],axes[2]);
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
