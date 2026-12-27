/** Three-component vector operations. Also used for *local* camera directions. */
export const add = (a, b) => [a[0]+b[0], a[1]+b[1], a[2]+b[2]];
export const sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
export const scale = (v, s) => [v[0]*s, v[1]*s, v[2]*s];
export const dot = (a, b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const norm = v => Math.hypot(...v);
export const unit = v => scale(v, 1/(norm(v) || 1));
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const radians = degrees => degrees * Math.PI / 180;
