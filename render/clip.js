import {add,sub,scale} from '../core/vector.js';

/** Clip a camera-space segment against the near plane and four edges before
 * dividing by depth. This keeps guides stable when flying through the plane.
 */
export function clipSegment(lens, a, b, near=.015) {
  const x = lens.cx/lens.f, y = lens.cy/lens.f;
  const delta = sub(b,a);
  let min=0, max=1;
  for (const [u,v] of [
    [a[2]-near, delta[2]],
    [a[2]*x-a[0], delta[2]*x-delta[0]], [a[2]*x+a[0], delta[2]*x+delta[0]],
    [a[2]*y-a[1], delta[2]*y-delta[1]], [a[2]*y+a[1], delta[2]*y+delta[1]],
  ]) {
    if (v === 0 && u < 0) return null;
    if (v>0) min=Math.max(min,-u/v);
    if (v<0) max=Math.min(max,-u/v);
    if (min>=max) return null;
  }
  return [add(a,scale(delta,min)),add(a,scale(delta,max))];
}

