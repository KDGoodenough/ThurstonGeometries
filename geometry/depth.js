// Depth is a relative display setting. Above the default, each geometry
// spends the extra range at its own rate: a hyperbolic ball gains cells
// exponentially, and Sol's inverse projection has a finite working radius.
// The interval [1, 2] thus spans the full usable extended range.
export function horizon(depth=1,normal,extended=2*normal) {
  return depth<=1 ? normal*depth : normal+(extended-normal)*Math.min(1,depth-1);
}

export function radiusFor(rule,depth) {
  return rule.range?.(depth) ?? rule.reach*depth;
}
