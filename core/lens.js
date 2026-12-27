import { unit, radians } from './vector.js';

/**
 * Rectilinear lens. Inputs and outputs are in CSS pixels. The camera frame
 * is (right, up, forward). This class knows nothing about world coordinates.
 */
export class Lens {
  constructor(width, height, fov = 62, fitWidth = false) {
    this.width = width;
    this.height = height;
    this.cx = width / 2;
    this.cy = height / 2;
    // Keep a useful horizontal view on narrow devices and tall windows.
    const lower = fitWidth ? Math.min(.69*this.cy,width*.42) : .69*this.cy;
    this.f = Math.max(lower, Math.min(this.cy, width * .36)) / Math.tan(radians(fov / 2));
  }
  ray(x, y) {
    return unit([x - this.cx, this.cy - y, this.f]);
  }
  project([right, up, forward]) {
    if (forward <= 1e-8) return null;
    const k = this.f / forward;
    return { x: this.cx + right*k, y: this.cy - up*k };
  }
  contains({x, y}, margin = 0) {
    return x >= -margin && x <= this.width+margin && y >= -margin && y <= this.height+margin;
  }
}
