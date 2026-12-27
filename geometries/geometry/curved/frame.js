// Draw the grid and place the starting dots in the same frame. The
// face mirrors of a {4,3,5} cube lie one inradius from its center.
export const cubeSinh=Math.sqrt(Math.cos(2*Math.PI/5));
export const cubeRadius=Math.asinh(cubeSinh);

export const shift=.38;
export function boost(p,t) {
  const [x,y,z,w]=p,a=Math.cosh(t),b=Math.sinh(t);
  return [x,y,a*z+b*w,a*w+b*z];
}

function rotate(p,t,i,j) {
  const c=Math.cos(t),s=Math.sin(t),q=p.slice();
  q[i]=c*p[i]-s*p[j];
  q[j]=s*p[i]+c*p[j];
  return q;
}
export function sphereFrame(pose,toWorld=false) {
  const map=toWorld
    ? p=>rotate(rotate(p,.62,1,2),-.32,0,1)
    : p=>rotate(rotate(p,.32,0,1),-.62,1,2);
  return {position:map(pose.position),frame:pose.frame.map(map)};
}
