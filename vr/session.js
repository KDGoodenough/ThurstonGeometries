import {hyperbolicMesh} from '../geometry/volume/quadric.js';
import {Tracking} from './tracking.js';
import {VRRenderer} from './gl.js';
import {Background} from './background.js';
import {Controls} from './controls.js';
import {Menu,rows} from './menu.js';
import {aimRay,drawEye,Pulse,waveSource} from './scene.js';
import {palette} from '../render/palette.js';
import {tilings} from '../geometry/spherical/grids.js';

function cycle(values,current,step) {
  return values[(values.indexOf(current)+step+values.length)%values.length];
}

async function surface(session) {
  const canvas=document.createElement('canvas');
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,xrCompatible:true});
  if(!gl) throw Error('VR requires WebGL 2.');
  await gl.makeXRCompatible();
  const layer=new XRWebGLLayer(session,gl,{
    alpha:false,antialias:false,depth:true,framebufferScaleFactor:.85
  });
  const renderer=new VRRenderer(gl);
  return {renderer,layer,canvas,release:()=>gl.bindFramebuffer(gl.FRAMEBUFFER,null)};
}

// Only this boundary knows about the WebXR session. The explorer owns all
// point history, model selection and view settings, including during VR.
export function bindVR(button,app,{xr=navigator.xr,createSurface=surface,createMenu=()=>new Menu(),createBackground=()=>new Background()}={}) {
  let busy=false;
  async function check() {
    try {button.hidden=!(await xr?.isSessionSupported('immersive-vr'));}
    catch {button.hidden=true;}
    // Preload the nearby mesh for the first XR frames while the
    // worker computes the full hyperbolic grid.
    if(!button.hidden) globalThis.requestIdleCallback?.(()=>{if(!busy) hyperbolicMesh();});
  }
  xr?.addEventListener('devicechange',check);
  check();

  async function start() {
    if(busy || button.hidden) return;
    button.disabled=busy=true;
    let session,output,reference,tracking,menu,last,pulse,ended=false,closing=false;
    const controls=new Controls();
    let pending=null,scale=1,vrDepth,background;
    const read=()=>({...app.read(),vrDepth});
    function cleanup() {
      if(ended) return;
      ended=true;
      reference?.removeEventListener('reset',recenter);
      session?.removeEventListener('visibilitychange',recenter);
      session?.removeEventListener('selectstart',select);
      output?.canvas.removeEventListener('webglcontextlost',lost);
      background?.dispose();
      output?.renderer.dispose();
      if(tracking) app.end(tracking.head);
      button.disabled=busy=false;
    }
    async function exit(error) {
      if(ended || closing) return;
      closing=true;
      try {await session?.end();}
      catch { /* The browser may already have ended the session. */ }
      finally {cleanup();}
      if(error) {
        console.warn('VR session',error);
        app.warn(error.name==='NotAllowedError' || error.name==='SecurityError'
          ? 'Allow immersive VR in your headset browser and try again.'
          : 'Could not run VR. Open this site directly in the Quest browser and try again.');
      }
    }
    function lost() {exit(Error('WebGL context lost'));}
    function recenter() {
      tracking?.recenter();
      last=undefined;
      pending=null;
      controls.reset();
    }
    function select(event) {
      // Tracked controllers use the edge-triggered gamepad path. Other
      // primary actions, including a hand pinch, can dismiss the guide.
      const source=event.inputSource;
      if(!source.gamepad || source.hand) pending=source;
    }
    function resetTracking(state) {
      background.reset();
      tracking=new Tracking(state.entry.model,state.pose,scale);
      pulse=null;
    }
    function action(name,step,state,now) {
      const {active,entry,spaces,color,distance,onGrid}=state;
      const change=(key,value)=>app.change(key,value,tracking.head);
      switch(name) {
        case 'exit': exit();break;
        case 'help': menu.mode='help';break;
        case 'depth': {
          const values=[.6,1,1.5,2,2.5,3,3.5,4];
          const current=vrDepth ?? state.settings.viewDepth;
          if(!values.includes(current)) {values.push(current);values.sort((a,b)=>a-b);}
          vrDepth=cycle(values,current,step);
          break;
        }
        case 'scale':
          scale=cycle([.5,1,2,4],scale,step);
          tracking.scale=scale;
          break;
        case 'space':
          change('space',cycle(spaces,active,step));
          resetTracking(app.read());
          break;
        case 'tiling':
          change('tiling',cycle(tilings.map(t=>t.n),entry.cells.n,step));
          resetTracking(app.read());
          break;
        case 'distance': {
          const values=[1,2,4,8,12,16,24];
          if(!values.includes(distance)) {values.push(distance);values.sort((a,b)=>a-b);}
          if(entry.cells.hit) values.push('face');
          change('distance',cycle(values,onGrid?'face':distance,step));
          break;
        }
        case 'color': change('color',cycle(Object.keys(palette),color,step));break;
        case 'reset':
          change('reset');
          resetTracking(app.read());
          menu.show('View reset',now);
          break;
        default: {
          const message=change(name);
          if(message && !menu.mode) menu.show(message,now);
        }
      }
    }
    function tick(now,frame) {
      if(session.visibilityState && session.visibilityState!=='visible') {
        if(last!==undefined) recenter();
        return;
      }
      const viewer=frame.getViewerPose(reference);
      if(!viewer) {if(last!==undefined) recenter();return;}
      const head=viewer.transform.matrix;
      const dt=last===undefined ? 0 : Math.min(.05,Math.max(0,(now-last)/1000));
      last=now;
      let state=read();
      if(state.entry.model!==tracking.model) resetTracking(state);
      const input=controls.read(session.inputSources,menu.mode,dt,Math.min(1.8*scale,state.settings.speed));
      const {keys,step,change,motion}=input;
      if(pending) {keys.add('place');input.aim=pending;pending=null;}
      const confirm=keys.has('a') || keys.has('place');
      const editing=menu.mode || keys.has('b');
      tracking.update(head,motion);
      if(keys.has('b')) {
        menu.mode=menu.mode==='menu'?null:'menu';
        menu.index=0;
        menu.until=0;
      } else if(menu.mode==='help') {
        if(confirm || keys.has('wave')) menu.mode=null;
      } else if(menu.mode==='menu') {
        const options=rows(state,scale);
        menu.index=(menu.index+step+options.length)%options.length;
        const [name,,value]=options[menu.index];
        if(confirm || (change && value)) action(name,change || 1,state,now);
      } else {
        if(keys.has('y')) action('reset',1,state,now);
        else if(keys.has('x')) action('undo',1,state,now);
        else if(keys.has('a')) action('repeat',1,state,now);
      }
      if(closing || ended) return;
      if(!tracking.previous) tracking.update(head);
      state=read();
      let ray=null;
      if(!editing && input.aim?.targetRaySpace) {
        const aim=frame.getPose(input.aim.targetRaySpace,reference);
        if(aim) ray=aimRay(state,tracking.view(aim.transform.matrix),scale);
      }
      if(!editing && (keys.has('place') || keys.has('wave'))) {
        if(!ray) menu.show(input.aim?'No target in range':'Point the right controller',now);
        else if(keys.has('place')) {
          menu.show(app.change('place',ray.target,tracking.head),now);
          state=read();
        } else {
          pulse=new Pulse(state,waveSource(state,ray));
          menu.show('Wave launched',now);
        }
      }
      if(pulse && !pulse.advance(state,tracking.head,menu.mode?0:dt)) pulse=null;
      menu.prepare(state,scale,now);
      const {layer,renderer}=output;
      const first=viewer.views[0];
      if(!first) return;
      const area=layer.getViewport(first);
      const field=area && background.prepare(state,tracking.head,first,area,now);
      for(const view of viewer.views) {
        const viewport=layer.getViewport(view);
        if(!viewport) continue;
        renderer.begin(layer.framebuffer,viewport,view.projectionMatrix);
        drawEye(renderer,state,tracking.view(view.transform.matrix),scale,ray,pulse,field);
        menu.draw(renderer,head,view);
        renderer.finish();
      }
      output.release();
    }
    function render(now,frame) {
      if(ended || closing) return;
      try {
        tick(now,frame);
        if(!ended && !closing) session.requestAnimationFrame(render);
      } catch(error) {exit(error);}
    }

    try {
      // This call must be made directly from the user's button click.
      session=await xr.requestSession('immersive-vr');
      session.addEventListener('end',cleanup,{once:true});
      reference=await session.requestReferenceSpace('local');
      if(ended) return;
      const next=await createSurface(session);
      if(ended) {next.renderer.dispose();return;}
      output=next;
      session.updateRenderState({baseLayer:output.layer,depthNear:.035,depthFar:2000});
      output.canvas.addEventListener('webglcontextlost',lost);
      reference.addEventListener('reset',recenter);
      session.addEventListener('visibilitychange',recenter);
      session.addEventListener('selectstart',select);
      menu=createMenu();
      background=createBackground();
      app.begin();
      resetTracking(app.read());
      session.requestAnimationFrame(render);
    } catch(error) {await exit(error);}
  }
  button.addEventListener('click',start);
  return {start,get active(){return busy;}};
}
