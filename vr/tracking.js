import {fly} from '../core/atlas.js';
import {reframe} from '../core/orientation.js';
import {cross,unit} from '../core/vector.js';

// WebXR matrices take local right, up, back axes into reference space.
// Use right, up, forward on BOTH sides of that transform. Reorthogonalize
// the float32 columns so the local axes remain orthonormal on long flights.
function axes(m) {
  const right=unit([m[0],m[1],-m[2]]);
  const forward=unit(cross(right,[m[4],m[5],-m[6]]));
  return [right,cross(forward,right),forward];
}
const transpose=a=>a.map((_,i)=>a.map(v=>v[i]));
const position=m=>[m[12],m[13],-m[14]];
const motion=([right,lift,forward])=>({right,lift,forward});

// The reference-space axes form a tangent frame at the head center.
// Parallel transport carries them along the flight, independently of
// the headset's absolute orientation. Never accumulate eye offsets.
export class Tracking {
  constructor(model,pose,scale=1) {
    this.model=model;
    this.head=pose;
    this.scale=scale;
    this.rotate=model.reframe ?? reframe;
    this.recenter();
  }

  // Calibrate the new reference origin against the last displayed pose.
  // Call on a reference-space reset or after a gap in tracking.
  recenter() {
    this.previous=null;
  }

  update(matrix,{right=0,lift=0,forward=0,yaw=0,pitch=0}={}) {
    const basis=axes(matrix),p=position(matrix);
    if(!this.previous) this.room=this.rotate(this.head,transpose(basis));
    const previous=this.previous ?? p;
    this.previous=p;
    if(yaw) this.room=this.model.turn(this.room,yaw,0);
    if(pitch) {
      // Pitch about the headset's current right axis, even when looking
      // sideways. Carry the turn back into the room frame so both eyes
      // and the controller ray follow it after the stick is released.
      const tilted=this.model.turn(this.rotate(this.room,basis),0,pitch);
      this.room=this.rotate(tilted,transpose(basis));
    }
    // Headset translations are in physical meters. Stick commands are
    // already in scene units, along the current viewing frame.
    const delta=p.map((v,i)=>this.scale*(v-previous[i])+
      basis[0][i]*right+basis[1][i]*lift+basis[2][i]*forward);
    if(delta.some(v=>v!==0)) this.room=fly(this.model,this.room,motion(delta));
    this.head=this.rotate(this.room,basis);
    return this.head;
  }

  // Use the actual per-eye / target-ray transform, including cant and IPD.
  // Keep the head's active chart for both eyes and the controller ray.
  view(matrix) {
    const delta=position(matrix).map((v,i)=>this.scale*(v-this.previous[i]));
    const moved=this.model.move(this.room,motion(delta));
    const view=this.rotate(moved,axes(matrix));
    if(view.address!==this.head.address) view.address=this.head.address;
    return view;
  }
}
