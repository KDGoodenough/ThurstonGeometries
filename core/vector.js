/** Three-component vector operations. Also used for *local* camera directions. */
export const add = (a, b) => [a[0]+b[0], a[1]+b[1], a[2]+b[2]];
export const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
export const scale = (v, s) => [v[0]*s, v[1]*s, v[2]*s];
export const dot = (a, b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const norm = v => Math.hypot(...v);
export const unit = v => scale(v, 1/(norm(v) || 1));
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const radians = degrees => degrees * Math.PI / 180;

export const cross = ([x,y,z],[a,b,c]) => [y*c-z*b,z*a-x*c,x*b-y*a];

// Rodrigues' rotation formula about a unit axis.
export function rotate(v,axis,angle) {
  const c=Math.cos(angle),s=Math.sin(angle);
  return add(add(scale(v,c),scale(cross(axis,v),s)),scale(axis,(1-c)*dot(v,axis)));
}
