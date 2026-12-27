// Progress is normalized. No time passes while paused or in a hidden tab.
export class Playback {
  constructor() {
    this.speed=1;
    this.reset();
  }
  reset(duration=0,play=false) {
    this.duration=duration;
    this.seek(0);
    this.playing=duration>0 && play;
  }
  seek(t) {
    this.progress=Math.min(1,Math.max(0,t));
    this.playing=false;
    this.last=null;
  }
  toggle() {
    if(!this.duration) return;
    if(this.progress>=1) this.seek(0);
    this.playing=!this.playing;
    this.last=null;
  }
  tick(now) {
    if(!this.playing) return false;
    const dt=this.last===null ? 0 : Math.min(.25,Math.max(0,(now-this.last)/1000));
    this.last=now;
    this.progress+=dt*this.speed/this.duration;
    if(this.progress>=1) this.seek(1);
    return true;
  }
}
