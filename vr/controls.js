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
    if(Math.max(Math.abs(x),Math.abs(y))<.22) this.menuReady=true;
    if(!this.ready) return result;
    if(editing) {
      if(mode==='menu' && this.menuReady && Math.max(Math.abs(x),Math.abs(y))>.48) {
        this.menuReady=false;
        if(Math.abs(y)>=Math.abs(x)) result.step=Math.sign(y);
        else result.change=Math.sign(x);
      }
      return result;
    }
    // Both axes turn at up to 60 degrees per second. A small cone around
    // each axis filters incidental input while allowing diagonal turns.
    const dt=Math.min(.05,Math.max(0,seconds));
    const angle=(axis,other)=>Math.sign(axis)*Math.max(0,Math.abs(axis)-.22*Math.abs(other))*Math.PI/3*dt || 0;
    const distance=dt*speed;
    // WebXR reports a negative vertical axis when the stick points up.
    result.motion={yaw:angle(u,v),pitch:angle(-v,u),right:x*distance,forward:-y*distance};
    return result;
  }
}
