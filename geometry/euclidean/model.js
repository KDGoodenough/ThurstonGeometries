import {add, sub, scale, dot, norm, clamp} from '../../core/vector.js';

const TAU = Math.PI * 2;
const wrap = a => a - TAU * Math.floor((a + Math.PI) / TAU);
const limit = Math.PI/2 - .00001;

/** World coordinates are right-handed with Z up. Heading zero faces +Y.
 * The short-lived basis is recomputed analytically to prevent rotation drift.
 */
export function frame({heading, pitch}) {
  const c = Math.cos(heading), s = Math.sin(heading);
  const a = Math.cos(pitch), b = Math.sin(pitch);
  const right = [c,-s,0], up = [-s*b,-c*b,a], forward = [s*a,c*a,b];
  return {
    right, up, forward,
    local: v => [dot(v,right),dot(v,up),dot(v,forward)],
    world: ([r,u,f]) => [r*c-u*s*b+f*s*a, -r*s-u*c*b+f*c*a, u*a+f*b],
  };
}

/** A Euclidean observer, including the geometry-specific coordinate chart. */
export const euclidean = {
  id: 'euclidean-v1',
  name: 'Euclidean space',
  axes: ['X','Y','Z'],
  examples: [
    {position: [-1.5, 9.5, 2.25], color: 'mint'},
    {position: [2.5, 15, 4.5], color: 'amber'},
    {position: [9, 19.5, 2.25], color: 'lilac'},
    {position: [9, 8.5, 3.5], color: 'rose'},
    {position: [4, 5.5, 1.5], color: 'blue'},
  ],
  home(aspect = 1.6) {
    const heading = .36;
    const back = Math.max(0, 5.4/aspect - 5.3);
    return {
      position: back === 0 ? [0,0,3] : [-back*Math.sin(heading), -back*Math.cos(heading), 3 + .24*back],
      heading, pitch: -.133 - Math.min(.09,.012*back)
    };
  },
  corner() {
    return { position:[0,0,10], heading:Math.PI/4, pitch:-Math.PI/2 };
  },
  reverse(pose) {
    return {...pose, heading:wrap(pose.heading+Math.PI), pitch:-pose.pitch};
  },
  samePoint: (p,q) => norm(sub(p,q)) < 1e-10,
  pointValid: p => Array.isArray(p) && p.length === 3 && p.every(n => Number.isFinite(n) && Math.abs(n) <= 1e12),
  coordinates: p => [...p],
  fromCoordinates: xyz => [...xyz],
  observerPoint: pose => [...pose.position],
  turn(pose, yaw, tilt) {
    return {...pose, heading: wrap(pose.heading+yaw), pitch: clamp(pose.pitch+tilt,-limit,limit)};
  },
  /** Flight follows the view. Lift follows the fixed vertical even when looking down. */
  move(pose, {right = 0, lift = 0, forward = 0}) {
    const displacement = frame(pose).world([right, 0, forward]);
    displacement[2] += lift;
    return {...pose, position: add(pose.position, displacement)};
  },
  /** Endpoint of a geodesic given an initial unit direction and arc length. */
  pointAt(pose, direction, length) {
    return add(pose.position, scale(frame(pose).world(direction),length));
  },
  /** The result is a list to allow multiple images of a point in other geometries. */
  images(pose, point) {
    const v = sub(point, pose.position);
    const distance = norm(v);
    if (distance < 1e-8) return [];
    return [{direction: frame(pose).local(scale(v,1/distance)), distance}];
  },
  /** Look at a point in place. Back away only if the observer is on top of it. */
  focus(pose, point) {
    const v = sub(point, pose.position);
    if (norm(v) < .1) return {...pose, position: sub(point,scale(frame(pose).forward, 3))};
    const [x,y,z] = v;
    return {...pose, heading: Math.atan2(x,y), pitch: Math.atan2(z,Math.hypot(x,y))};
  },
  mix(a, b, t) {
    return {
      position: add(a.position,scale(sub(b.position,a.position),t)),
      heading: a.heading + wrap(b.heading-a.heading)*t,
      pitch: a.pitch+(b.pitch-a.pitch)*t,
    };
  },
  gridHit(pose, direction) {
    const down = frame(pose).world(direction)[2];
    const distance = -pose.position[2] / down;
    if (!Number.isFinite(distance) || distance <= 0 || distance > 1e5) return null;
    const p = this.pointAt(pose,direction,distance);
    p[2] = 0;
    return p;
  },
};
