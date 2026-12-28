import {unit,add,scale} from '../../core/vector.js';
import {subdivisionLines,subdivisionNodes,verticalIntervals,gridWeights} from '../volume/spherical-grid.js';
import {horizontalLog,localFrame,R,SIDE} from './model.js';

// A prism is a spherical square times an interval. Split each factor,
// then cross all the horizontal arcs with the new heights and all the
// spherical grid vertices with the vertical line. Shared edges occur once.
const n=6;
const arcs=subdivisionLines(n,3,true).map(({a,b,level})=>({
  level,points:Array.from({length:2*n+1},(_,i)=>unit(add(scale(a,2*n-i),scale(b,i))))
}));
const posts=subdivisionNodes(n,3);
// Six intervals on a spherical axis still correspond to eight in height.
const layers=verticalIntervals[n];
const heights=Array.from({length:layers},(_,i)=>
  [1,2,4,6].find(level=>i%(layers/verticalIntervals[level])===0));

// Keep the original walls visible through the full depth. Finer grids
// fade sooner so that they don't hide the view down the line factor.
const limits={2:5.5*SIDE,4:3.75*SIDE,6:2.55*SIDE};
const strength={2:.67,4:.46,6:.30};

export function drawInterior(pose,wire,depth) {
  const weights=gridWeights(depth);
  if(!weights[2]) return;
  const {local}=localFrame(pose),eye=pose.position;
  const [right,up,forward]=local([0,0,0],1);
  // Project once per horizontal sample. In S² × R the height just adds
  // a fixed camera vector, even while the observer is looking straight up.
  function project(p) {
    const h=horizontalLog(eye,p);
    return h && local(h,0);
  }
  const at=([x,y,z],dz)=>[x+right*dz,y+up*dz,z+forward*dz];
  const base=Math.round(eye[3]/SIDE)*SIDE-eye[3];
  const levels={};
  for(const level of [2,4,6]) {
    const limit=limits[level],step=SIDE/verticalIntervals[level],rows=[];
    levels[level]=rows;
    if(!weights[level]) continue;
    // Combine all arc and height levels. A midpoint of a coarse arc
    // inserted at a new height still belongs to the finer grid.
    for(let k=Math.ceil((-limit-base)/step);k<=(limit-base)/step;k++) {
      const rowLevel=heights[Math.abs(k)*(layers/verticalIntervals[level])%layers];
      const dz=base+k*step;
      rows.push({dz,rowLevel,z2:dz*dz});
    }
  }
  const fade=(level,d2)=>{
    const remaining=1-d2/(limits[level]*limits[level]);
    return remaining>0 ? weights[level]*strength[level]*remaining*remaining : 0;
  };
  // Cull outside the view before allocating vectors for each slice.
  // Without a lens, geometry consumers receive the complete grid.
  const lens=wire.lens,sx=lens && lens.cx/lens.f,sy=lens && lens.cy/lens.f;
  function outside(v,dz) {
    const x=v[0]+right*dz,y=v[1]+up*dz,z=v[2]+forward*dz;
    return (z<0 ? 1:0) | (x>sx*z ? 2:0) | (x< -sx*z ? 4:0) |
      (y>sy*z ? 8:0) | (y< -sy*z ? 16:0);
  }
  for(const {level,points} of arcs) {
    if(!weights[level]) continue;
    const samples=points.map(project);
    // Each line and height pair belongs to just one subdivision level.
    const rows=[];
    for(const fine of [2,4,6]) if(fine>=level)
      for(const row of levels[fine]) if(Math.max(level,row.rowLevel)===fine) rows.push(row);
    for(let i=1;i<samples.length;i++) {
      const a=samples[i-1],b=samples[i];
      if(!a || !b) continue;
      // Adjacent samples can jump across the opposite pole, where
      // there is no unique shortest horizontal viewing direction.
      if((a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2>=R*R) continue;
      const h2=((a[0]+b[0])**2+(a[1]+b[1])**2+(a[2]+b[2])**2)/4;
      for(const {dz,z2,rowLevel} of rows) {
        if(lens && (outside(a,dz) & outside(b,dz))) continue;
        const opacity=fade(Math.max(level,rowLevel),h2+z2);
        if(opacity>.012) wire.edge(at(a,dz),at(b,dz),opacity,false,false);
      }
    }
  }
  for(const {p,level} of posts) {
    if(!weights[level]) continue;
    const v=project(p);
    if(!v) continue;
    const h2=v[0]**2+v[1]**2+v[2]**2;
    for(const {dz,z2} of levels[level]) {
      const step=SIDE/verticalIntervals[level];
      if(lens && (outside(v,dz) & outside(v,dz+step))) continue;
      const opacity=fade(level,h2+(dz+step/2)**2);
      if(opacity>.012) wire.edge(at(v,dz),at(v,dz+step),opacity,false,false);
      if(level===2 && wire.node) {
        const alpha=fade(level,h2+z2);
        if(alpha>.15) wire.node(at(v,dz),alpha*.85);
      }
    }
  }
}
