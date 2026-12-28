import {frame,turn,reverse,focusDirection,mixOrientation} from '../../core/orientation.js';
import {add,sub,scale,norm} from '../../core/vector.js';

export {frame};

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
  turn,reverse,
  samePoint: (p,q) => norm(sub(p,q)) < 1e-10,
  pointValid: p => Array.isArray(p) && p.length === 3 && p.every(n => Number.isFinite(n) && Math.abs(n) <= 1e12),
  coordinates: p => [...p],
  fromCoordinates: xyz => [...xyz],
  observerPoint: pose => [...pose.position],
  move(pose, {right = 0, lift = 0, forward = 0}) {
    const displacement = frame(pose).world([right, lift, forward]);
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
    return focusDirection(pose,frame(pose).local(v));
  },
  mix(a, b, t) {
    return {
      position: add(a.position,scale(sub(b.position,a.position),t)),
      ...mixOrientation(a,b,t)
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
