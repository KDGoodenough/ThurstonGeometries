import {rollFrame} from '../../core/roll.js';

// Both product spaces first resolve horizontal motion into right and north.
// Pitch mixes north with height, then roll turns the image in its own plane.
export function productView(pose) {
  const c=Math.cos(pose.pitch),s=Math.sin(pose.pitch),roll=rollFrame(pose);
  return {
    local(x,y,z) {
      return roll.local([x,c*z-s*y,s*z+c*y]);
    },
    world(ray) {
      const [x,y,z]=roll.world(ray);
      return [x,c*z-s*y,s*z+c*y];
    }
  };
}
