// Quest Touch uses the WebXR standard gamepad layout. Indices 0 and 1
// on the axes are reserved for a touchpad, even on a stick-only device.
function stick(pad) {
  const x=pad?.axes[2] || 0,y=pad?.axes[3] || 0;
  const r=Math.hypot(x,y);
  if(r<=.16) return [0,0];
  const gain=((Math.min(1,r)-.16)/.84)**1.4/r;
  return [x*gain,y*gain];
}

export class Controls {
  constructor() {this.reset();}
  reset() {
    this.held=new WeakMap();
    this.ready=false;
    this.inMenu=false;
    this.turnReady=false;
    this.menuReady=false;
  }
  read(sources,mode,seconds,speed) {
    const keys=new Set();
    let left,right,aim;
    for(const source of sources) {
      const pad=source.gamepad;
      if(!pad || source.hand) continue;
      const primary=source.handedness!=='left';
      if(primary) {right=pad;aim=source;}
      else left=pad;
      const last=this.held.get(source),now=[];
      for(const [index,name] of [[0,primary?'place':'wave'],[4,primary?'a':'x'],[5,primary?'b':'y']]) {
        now[index]=Boolean(pad.buttons[index]?.pressed);
        // Ignore the press that opened VR or returned from a system menu.
        if(last && !last[index] && now[index]) keys.add(name);
      }
      this.held.set(source,now);
    }
    const [x,y]=stick(left),[u,v]=stick(right);
    const motion={},result={keys,aim,motion,step:0,change:0};
    // A stick can take several frames to reach a menu threshold. Require
    // release on entry and exit, never halfway through a deliberate flick.
    const editing=Boolean(mode || keys.has('b'));
    if(editing!==this.inMenu) this.ready=false;
    this.inMenu=editing;
    if(Math.hypot(x,y,u,v)<.2) this.ready=true;
    if(Math.abs(u)<.23) this.turnReady=true;
    if(Math.max(Math.abs(x),Math.abs(y))<.22) this.menuReady=true;
    if(!this.ready) return result;
    if(editing) {
      this.turnReady=false;
      if(mode==='menu' && this.menuReady && Math.max(Math.abs(x),Math.abs(y))>.48) {
        this.menuReady=false;
        if(Math.abs(y)>=Math.abs(x)) result.step=Math.sign(y);
        else result.change=Math.sign(x);
      }
      return result;
    }
    // A horizontal flick is a single 30° turn, never continuous roll.
    const vertical=Math.abs(v)>Math.abs(u);
    if(!vertical && Math.abs(u)>.61 && this.turnReady) {
      motion.yaw=Math.sign(u)*Math.PI/6;
      this.turnReady=false;
    }
    const lift=vertical ? -v : 0;
    const distance=Math.min(.05,Math.max(0,seconds))*speed/Math.max(1,Math.hypot(x,y,lift));
    return Object.assign(result,{motion:{...motion,right:x*distance,forward:-y*distance,lift:lift*distance}});
  }
}
