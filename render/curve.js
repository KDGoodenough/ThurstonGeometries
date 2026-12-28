// Distance from a projected sample to the finite chord, measured in
// units of focal length. A sample can turn back past either endpoint.
// Callers handle points on or behind the lens before perspective division.
export function needsSplit(a,m,b,tolerance) {
  const x=a[0]/a[2],y=a[1]/a[2];
  const dx=b[0]/b[2]-x,dy=b[1]/b[2]-y;
  const u=m[0]/m[2]-x,v=m[1]/m[2]-y;
  const span=dx*dx+dy*dy,along=u*dx+v*dy;
  const limit=tolerance*tolerance;
  if(along<=0) return u*u+v*v>limit;
  if(along>=span) return (u-dx)**2+(v-dy)**2>limit;
  const cross=u*dy-v*dx;
  return cross*cross>limit*span;
}
