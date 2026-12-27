// Both pentagon tilings have the same five mirror generators. Each
// involution toggles one bit. Relations between adjacent mirrors only
// swap two bits' order, so this label is independent of the path.
// Undo the observer's fold by XOR to keep the very same distant cells
// visible as the eye moves through a mirror. Give each label a different
// horizon to thin out the exponentially growing distant layers.
const extra=Array.from({length:32},(_,i)=>i ? -.4*Math.log((i*13%32)/32) : Infinity);
// Visit the longest horizons first so a shared vertex always uses
// the most visible of its incident columns.
const order=extra.map((_,i)=>i).sort((a,b)=>extra[b]-extra[a]);
export function sampleColumns(groups,eyeLabel,full,radius,close) {
  const columns=[];
  for(const label of order) {
    const limit=Math.min(radius,full+extra[label]);
    // A folded sample is at most 0.85 from its column axis.
    const cutoff=Math.cosh(limit+.85);
    for(const cell of groups[label^eyeLabel]) {
      if(close(cell,cutoff)) columns.push({cell,limit});
    }
  }
  return columns;
}
export function groupColumns(cells) {
  const groups=Array.from({length:32},()=>[]);
  for(const cell of cells) groups[cell.label].push(cell);
  return groups;
}

// Cull a repeated dot while still in the folded frame. Include the
// 20-pixel margin used by the shared marker renderer.
export function viewTest({lens}) {
  const x=(lens.cx+20)/lens.f,y=(lens.cy+20)/lens.f;
  return (u,v,w)=>w>0 && Math.abs(u)<=x*w && Math.abs(v)<=y*w;
}

const weights=new WeakMap();
export const detailOpacity=p=>weights.get(p)??1;
export function fadeCopy(p,d,limit,radius) {
  if(limit<radius && limit-d<.35) weights.set(p,Math.max(0,(limit-d)/.35));
  return p;
}
