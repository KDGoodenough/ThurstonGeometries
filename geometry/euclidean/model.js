import {mixRoll, rollFrame} from '../../core/roll.js';
import {add, sub, scale, dot, norm, clamp} from '../../core/vector.js';

const TAU = Math.PI * 2;
const wrap = a => a - TAU * Math.floor((a + Math.PI) / TAU);
const limit = Math.PI/2 - .00001;

/** World coordinates are right-handed with Z up. Heading zero faces +Y.
 * The short-lived basis is recomputed analytically to prevent rotation drift.
 */
export function frame(pose) {
  const {heading, pitch} = pose;
  const c = Math.cos(heading), s = Math.sin(heading);
  const a = Math.cos(pitch), b = Math.sin(pitch);
  const right = [c,-s,0], up = [-s*b,-c*b,a], forward = [s*a,c*a,b];
  // Fold optical roll into the basis once. The same transform then
  // projects every vertex, marker and wave particle in the scene.
  if (pose.roll) {
    const {local} = rollFrame(pose);
    for (let i=0; i<3; i++) [right[i], up[i]] = local([right[i], up[i], forward[i]]);
  }
  return {
    right, up, forward,
    local: v => [dot(v,right),dot(v,up),dot(v,forward)],
    world: ([r,u,f]) => right.map((x,i) => r*x+u*up[i]+f*forward[i]),
  };
}

/** A Euclidean observer, including the geometry-specific coordinate chart. */
export const euclidean = {
  id: 'euclidean-v1',
  name: 'Euclidean space',
  axes: ['X','Y','Z'],
  exampleName:'Regular tetrahedron',
  // Alternate vertices of the grid's 3-unit half cell. Taking a full
  // 6-unit cell instead would identify all four corners under Repeat.
  examples:[
    {position:[3,9,0],color:'mint'},
    {position:[6,9,3],color:'amber'},
    {position:[6,12,0],color:'rose'},
    {position:[3,12,3],color:'blue'}
  ],
  home(aspect = 1.6) {
    // Look through the center of the half cell. Back up along the
    // same ray when a narrow portrait view needs extra room.
    const heading=Math.atan2(4.5,10.5),pitch=Math.atan2(-1.5,Math.hypot(4.5,10.5));
    const back = Math.max(0, 5.4/aspect - 5.3);
    return {
      position: back === 0 ? [0,0,3] : [-back*Math.sin(heading), -back*Math.cos(heading), 3 - Math.tan(pitch)*back],
      heading, pitch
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
      roll: mixRoll(a,b,t),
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
