import {boost,cubeRadius,shift,sphereFrame} from './frame.js';
import {sphericalOffset} from '../volume/spherical-grid.js';
import {ring} from '../patterns.js';
import { dot, norm, scale, unit, sub, clamp } from '../../core/vector.js';

// Unit ambient quadric. The first three entries are spatial and the last
// carries sign k. World distances are measured in units of R.
export const R = 10;
const PI = Math.PI;
const H_LIMIT = 11;
const cross = ([x,y,z],[a,b,c]) => [y*c-z*b,z*a-x*c,x*b-y*a];
const combine = (a,v,b,w) => v.map((x,i) => a*x+b*w[i]);
const product = (k,a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+k*a[3]*b[3];
const local = (axes,k,q) => axes.map(e => product(k,e,q));
const ambient = (axes,v) => axes[0].map((_,i) =>
  axes[0][i]*v[0]+axes[1][i]*v[1]+axes[2][i]*v[2]);

// Rotate a camera around a unit axis in its own frame.
function rotateFrame(pose, axis, theta) {
  const c=Math.cos(theta), s=Math.sin(theta);
  const frame = [[1,0,0],[0,1,0],[0,0,1]].map(v => {
    const dir = combine(c,v,s,cross(axis,v));
    return ambient(pose.frame,combine(1,dir,(1-c)*dot(axis,v),axis));
  });
  return {position:pose.position,frame};
}

// Axis of the relative rotation. Use the symmetric part at a half turn,
// where the antisymmetric part vanishes.
function relativeRotation(columns) {
  const [a,b,c]=columns;
  const cosine=clamp((a[0]+b[1]+c[2]-1)/2,-1,1);
  const skew=[b[2]-c[1],c[0]-a[2],a[1]-b[0]];
  if (cosine > -.99999) return [unit(skew),Math.acos(cosine)];
  const diag=[a[0],b[1],c[2]];
  const i=diag.indexOf(Math.max(...diag));
  const axis=unit(columns.map((v,j) => (v[i]+columns[i][j])/2-(i===j ? cosine : 0)));
  return [dot(axis,skew) < 0 ? scale(axis,-1) : axis,Math.acos(cosine)];
}

function makeModel(k) {
  const sphere = k===1;
  const C = sphere ? Math.cos : Math.cosh;
  const S = sphere ? Math.sin : Math.sinh;
  const name = sphere ? 'Spherical space' : 'Hyperbolic space';
  const inner = (v,w) => product(k,v,w);
  const camera = (pose,p) => local(pose.frame,k,p);

  // The coordinate lines are successive perpendicular displacements
  // X, then Y in the reference surface, then signed normal height Z.
  function chart([X,Y,Z]) {
    const x=X/R, y=Y/R, z=Z/R;
    const sx=S(x), cx=C(x), sy=S(y), cy=C(y), sz=S(z), cz=C(z);
    return {
      position:[sx*cy*cz,sy*cz,sz,cx*cy*cz],
      basis:[
        [cx,0,0,-k*sx],
        [-k*sx*sy,cy,0,-k*cx*sy],
        [-k*sx*cy*sz,-k*sy*sz,cz,-k*cx*cy*sz]
      ]
    };
  }
  function coordinates([x,y,z,w]) {
    if (sphere) {
      const r=Math.hypot(x,w), h=Math.hypot(r,y);
      return [r<1e-12 ? 0 : R*Math.atan2(x,w),
              h<1e-12 ? 0 : R*Math.atan2(y,r), R*Math.atan2(z,h)];
    }
    const cz=Math.hypot(1,z);
    return [R*Math.asinh(x/Math.hypot(cz,y)),R*Math.asinh(y/cz),R*Math.asinh(z)];
  }
  function fromCoordinates(xyz) {
    if(sphere && (Math.abs(xyz[0])>PI*R || Math.max(Math.abs(xyz[1]),Math.abs(xyz[2]))>PI*R/2)) return null;
    return chart(xyz).position;
  }
  function pointValid(p) {
    return Array.isArray(p) && p.length===4 && p.every(Number.isFinite)
      && (sphere || (p[3] >= 1-1e-10 && p[3]<=C(H_LIMIT)+1e-6))
      && Math.abs(inner(p,p)-k)<(sphere ? 1e-8 : 3e-6);
  }
  function samePoint(a,b) {
    return Math.hypot(...a.map((v,i)=>v-b[i])) < 1e-9;
  }
  function turn(pose,yaw,pitch) {
    const around=rotateFrame(pose,[0,1,0],yaw);
    return rotateFrame(around,[1,0,0],-pitch);
  }
  function home() {
    // Look at the same cell for every aspect ratio. An oblique view of
    // the octahedron keeps all three pairs of opposites separate.
    const {position,basis}=chart(sphere ? [14,-5,6.5] : [0,0,5.3]);
    const pose=focus({position,frame:[basis[0],basis[2],basis[1]]},center.position);
    // Leave room beneath the wider octahedron for the placement toolbar.
    return sphere ? turn(pose,0,-.044) : pose;
  }

  function corner(height=sphere ? 11 : 15.3) {
    // Upper left corner on the central tile. Stand on its normal.
    const ch=Math.cos(PI/5)/Math.sin(PI/4);
    const a=sphere ? 1 : Math.sqrt(ch*ch-1)/ch;
    const w=1/Math.sqrt(1+2*k*a*a);
    const [x,y]=coordinates([-a*w,a*w,0,w]);
    const {position,basis}=chart([x,y,height]);
    return {position,frame:[basis[0],basis[1],basis[2].map(n=>-n)]};
  }
  function reverse(pose) { return turn(pose,PI,0); }

  // Remove floating-point drift in an orthonormal tangent space. The
  // chart here only supplies a temporary basis, never a roll constraint.
  function repair(p,axes) {
    const {position,basis}=chart(coordinates(p));
    const r=unit(local(basis,k,axes[0]));
    const u0=local(basis,k,axes[1]);
    const u=unit(sub(u0,scale(r,dot(r,u0))));
    const f=cross(u,r); // Camera components are ordered right, up, forward.
    return {position,frame:[r,u,f].map(v=>ambient(basis,v))};
  }
  function pointAt(pose,direction,distance) {
    const t=distance/R;
    return combine(C(t),pose.position,S(t),ambient(pose.frame,direction));
  }
  function travel(pose,direction,t) {
    const v=ambient(pose.frame,direction);
    const next=combine(C(t),pose.position,S(t),v);
    // Only the component parallel to v changes during parallel transport.
    const delta=combine(C(t)-1,v,-k*S(t),pose.position);
    return repair(next,pose.frame.map((e,i)=>combine(1,e,direction[i],delta)));
  }
  function move(pose,{right=0,lift=0,forward=0}) {
    const delta=[right,lift,forward], d=norm(delta);
    if (!d) return pose;
    const next=travel(pose,scale(delta,1/d),d/R);
    // Avoid catastrophic cancellation in the double-precision hyperboloid.
    if (!sphere && next.position[3] > C(H_LIMIT)) return pose;
    return next;
  }
  function images(pose,p) {
    if(samePoint(pose.position,p)) return [];
    const v=camera(pose,p), length=norm(v);
    if (length<1e-10) return []; // Also the antipode on S³.
    const direction=scale(v,1/length);
    const t=sphere ? Math.atan2(length,inner(pose.position,p)) : Math.asinh(length);
    const short={direction,distance:R*t,spread:R*length};
    return sphere ? [short,{direction:scale(direction,-1),distance:R*(2*PI-t),
                          spread:short.spread,long:true}] : [short];
  }
  function focus(pose,p) {
    let image=images(pose,p)[0];
    if(!image || image.spread<.08) {
      pose=move(pose,{forward:-2});
      image=images(pose,p)[0];
      if(!image) {
        pose=move(pose,{forward:2});
        image=images(pose,p)[0];
      }
    }
    if(!image) return pose;
    const [x,y,z]=image.direction;
    return turn(pose,Math.atan2(x,z),Math.atan2(y,Math.hypot(x,z)));
  }
  function mix(a,b,t) {
    if(t<=0) return a;
    if(t>=1) return b;
    let mid=a, end=a;
    if (!samePoint(a.position,b.position)) {
      const path=images(a,b.position)[0] || {direction:[0,0,1],distance:PI*R};
      // Reset jumps when two hyperbolic endpoints are extremely far apart.
      if (!sphere && path.distance>R*H_LIMIT) return b;
      mid=travel(a,path.direction,t*path.distance/R);
      end=travel(a,path.direction,path.distance/R);
    }
    const [axis,angle]=relativeRotation(b.frame.map(e=>camera(end,e)));
    return rotateFrame(mid,axis,t*angle);
  }

  function gridHit(pose,direction) {
    const z=pose.position[2], vz=ambient(pose.frame,direction)[2];
    if(Math.abs(z)<1e-9) return null;
    let t;
    if(sphere) {
      t=Math.atan2(-z,vz);
      if(t<0) t+=PI;
    } else {
      const ratio=-z/vz;
      if(!(ratio>0 && ratio<1)) return null;
      t=Math.atanh(ratio);
    }
    const hit=pointAt(pose,direction,t*R);
    hit[2]=0;
    return pointValid(hit) ? hit : null;
  }
  function foot(p) {
    const divisor=sphere ? Math.hypot(p[0],p[1],p[3]) : Math.hypot(1,p[2]);
    return divisor<1e-9 ? null : [p[0]/divisor,p[1]/divisor,0,p[3]/divisor];
  }
  function chartAxes(pose) {
    return chart(coordinates(pose.position)).basis.map(v=>camera(pose,v));
  }
  // The +W cube of the spherical grid has tangent axes X, Y and Z.
  // Its octahedron meets the six outer subdivision points along those axes.
  // In H³ the next cube is two inradii along Y. Place the pentagon in
  // its XZ midplane with one vertex up and its opposite side along X.
  const t=2*cubeRadius;
  const center=sphere
    ? sphereFrame({position:[0,0,0,1],frame:[[1,0,0,0],[0,1,0,0],[0,0,1,0]]},true)
    : {position:boost([0,S(t),0,C(t)],shift),
       frame:[[1,0,0,0],[0,0,1,0],[0,C(t),0,S(t)]].map(v=>boost(v,shift))};
  const exampleName=sphere ? 'Spherical octahedron' : 'Hyperbolic pentagon';
  const examples=sphere
    ? [-1,1].flatMap(sign=>[0,1,2].map(i=>{
        const axis=[0,0,0];
        axis[i]=sign;
        return {position:pointAt(center,axis,R*Math.atan(sphericalOffset)),color:['mint','amber','rose'][i]};
      }))
    : ring(5,(a,i)=>({position:pointAt(center,[Math.cos(a),Math.sin(a),0],.8*R*cubeRadius),
                       color:['mint','blue','lilac','rose','amber'][i]}),PI/2);
  return {
    id:(sphere?'spherical':'hyperbolic')+'-v1', name, k, R, axes:['X','Y','Z'], exampleName, examples,
    observerPoint:pose=>[...pose.position], home, corner, reverse, samePoint, pointValid,
    coordinates, fromCoordinates, turn, move, focus, mix, pointAt, images,
    gridHit, foot, chartAxes, inner, camera,
  };
}

export const spherical=makeModel(1);
export const hyperbolic=makeModel(-1);
