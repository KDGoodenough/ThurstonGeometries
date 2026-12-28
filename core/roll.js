// Roll is rotation about the viewing axis.
// Geometry calculations keep their usual vertical convention. These two
// inverse maps only change the choice of right/up axes in the image.
const identity=v=>v;
const level={local:identity,world:identity};

export function rollFrame({roll=0}) {
  if(!roll) return level;
  const c=Math.cos(roll),s=Math.sin(roll);
  return {
    local:([x,y,z])=>[c*x+s*y,c*y-s*x,z],
    world:([x,y,z])=>[c*x-s*y,c*y+s*x,z]
  };
}
