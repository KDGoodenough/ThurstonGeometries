// Depth is a relative display setting. Above 1, each geometry extends
// the range at its own rate. A hyperbolic ball gains cells
// exponentially, and Sol's inverse projection has a finite working radius.
// Nil, Sol and the SL₂ cover use their original local neighborhoods.
export function maximumDepth(space) {
  return ['nil','sol','sl2'].includes(space) ? 2 : 4;
}

export function horizon(depth=1,normal,extended=2*normal) {
  return depth<=1 ? normal*depth : normal+(extended-normal)*Math.min(1,depth-1);
}

export function radiusFor(rule,depth) {
  return rule.range?.(depth) ?? rule.reach*depth;
}

// Keep the former range intact through 2, then extend to the new far
// horizon. Some numerical inverse maps have a model-specific limit.
export function deepHorizon(depth=1,normal,extended,max=extended*2) {
  return depth<=2 ? horizon(depth,normal,extended) :
    extended+(max-extended)*Math.min(1,(depth-2)/2);
}
