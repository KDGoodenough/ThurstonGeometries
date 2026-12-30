import {spherical as S} from '../curved/model.js';
import {sphereFrame} from '../curved/frame.js';
import {mesh} from './mesh.js';

const world=position=>sphereFrame({position,frame:[]},true).position;
const unit=v=>{
  const r=Math.hypot(...v);
  return v.map(t=>t/r);
};

// View the reference cell obliquely. Move the camera along the same ray
// as its target shrinks, then rotate the pole to the selected cell center.
function camera(center,distance,turn) {
  const pole=[0,0,0,1];
  const initial=S.focus(S.home(),pole);
  const target=S.move(initial,{forward:S.images(initial,pole)[0].distance});
  const local=sphereFrame(S.move(turn ? S.turn(target,...turn) : target,{forward:-distance}));
  const map=([x,y,z,w])=>{
    const [a,b,c,d]=center;
    return [d*x+a*w+b*z-c*y,d*y-a*z+b*w+c*x,d*z+a*y-b*x+c*w,d*w-a*x-b*y-c*z];
  };
  return sphereFrame({position:map(local.position),frame:local.frame.map(map)},true);
}

export function sphereModel(n) {
  if(n===8) return S;
  const {vertices,cells,centers}=mesh(n);
  // Pick a cell close to the chart origin, away from the seam at −W.
  const k=centers.reduce((m,p,i)=>centers[m][3]>=p[3] ? m : i,0);
  const center=centers[k];
  let shape=cells[k].map(i=>vertices[i]);
  let exampleName=n===24 ? 'Inset octahedron' : 'Inset tetrahedron';
  let colors=['mint','amber','rose','blue','lilac','mint'];
  if(n===120) {
    // The local axes pass through six edge midpoints of the dodecahedron.
    shape=[-1,1].flatMap(sign=>[0,1,2].map(j=>
      unit([0,1,2].map(i=>i===j ? .24*sign : 0).concat(1))));
    colors=['mint','amber','rose','mint','amber','rose'];
    exampleName='Spherical octahedron';
  } else if(n===14400) {
    // The four kinds of chamber vertex lie in distinct orbits. Shared
    // corners merge naturally into one point at each of the 2,640 nodes.
    exampleName='Chamber corners';
  } else {
    const inset=n===5 ? .49 : .67;
    shape=shape.map(p=>unit(center.map((x,i)=>x+p[i]*inset)));
  }
  const distance=({5:20,16:12,24:10,120:7.5,600:5.5,14400:6})[n];
  // The sparse tetrahedral grids need an oblique angle that also puts
  // a junction in view on both portrait and landscape screens.
  const turn=({5:[2.464,-1.008],16:[2.445,1.492]})[n];
  const examples=shape.map((p,i)=>({position:world(p),color:colors[i]}));
  return {...S,exampleName,examples,home:()=>camera(center,distance,turn)};
}
