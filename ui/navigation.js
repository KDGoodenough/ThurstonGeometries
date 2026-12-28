import {SHOW_HOLONOMY} from '../core/views.js';
import {clamp} from '../core/vector.js';

const keys = new Set(['KeyW','KeyS','KeyA','KeyD','KeyQ','KeyE','ShiftLeft','ShiftRight','ArrowLeft','ArrowUp','ArrowDown','ArrowRight']);
const typing = target => target.matches('input:not([type="checkbox"]):not([type="range"]),select,textarea,[contenteditable=true]');
const axis = (set,positive,negative) => Number(set.has(positive)) - Number(set.has(negative));

// A control owns one pointer until release. A second thumb can use any
// other control without stealing this one, even if the thumbs cross.
function bindHold(element,poll,update,clear) {
  let owner=null;
  function reset() {
    const id=owner;
    owner=null;
    clear();
    if(id!==null && element.hasPointerCapture(id)) element.releasePointerCapture(id);
  }
  element.addEventListener('pointerdown',e=>{
    if(owner!==null || e.button!==0) return;
    poll();
    owner=e.pointerId;
    element.setPointerCapture(owner);
    update(e);
  });
  element.addEventListener('pointermove',e=>{
    if(e.pointerId===owner) update(e);
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture']) {
    element.addEventListener(name,e=>{
      if(e.pointerId!==owner) return;
      if(name==='pointerup') poll();
      reset();
    });
  }
  return reset;
}

function bindStick(element,poll,look=false) {
  const knob=element.firstElementChild;
  const stick={x:0,y:0};
  stick.reset=bindHold(element,poll,e=>{
    const rect=element.getBoundingClientRect();
    if(!rect.width) return stick.reset();
    const x=e.clientX-rect.left-rect.width/2, y=e.clientY-rect.top-rect.height/2;
    const range=rect.width*.31;
    const distance=Math.hypot(x,y);
    const scale=Math.max(range,distance);
    knob.style.transform='translate('+x/scale*range+'px,'+y/scale*range+'px)';

    // A small neutral zone and a gentle response near center allow
    // precise aiming. At the rim the camera turns at full speed.
    let gain=1/scale;
    if(look) {
      const t=clamp((distance/range-.12)/.88,0,1);
      gain=distance ? t*(.5+.5*t)/distance : 0;
    }
    stick.x=x*gain;
    stick.y=y*gain;
  },()=>{
    stick.x=stick.y=0;
    knob.style.transform='';
  });
  return stick;
}

/** Translate raw input into motion intents. No world coordinates here. */
export function bindNavigation(canvas, actions, speed) {
  const held=new Set();
  let active=null;
  let last=performance.now();
  const move=bindStick(document.querySelector('#stick'),poll);
  const look=bindStick(document.querySelector('#lookStick'),poll,true);
  const lifts=new Set();
  const liftResets=Array.from(document.querySelectorAll('#lift button'),(btn,i)=>
    bindHold(btn,poll,()=>lifts.add(i),()=>lifts.delete(i)));

  function reset() {
    held.clear();
    move.reset();
    look.reset();
    for(const release of liftResets) release();
    endDrag();
  }
  function endDrag(hover=null) {
    const id=active?.id;
    active=null;
    if(id!==undefined && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    canvas.classList.remove('dragging');
    actions.hover(hover);
  }
  window.addEventListener('blur',reset);
  document.addEventListener('visibilitychange',reset);
  document.addEventListener('keydown',e=>{
    if(document.querySelector('dialog[open]')) return;
    if(e.code==='Escape') { actions.escape(); return; }
    if(typing(e.target)) return;
    if(e.ctrlKey || e.metaKey) {
      if(e.code==='KeyZ' || e.code==='KeyY') {
        e.preventDefault();
        actions.command(e.code==='KeyY'||e.shiftKey?'redo':'undo');
      }
      return;
    }
    if(e.altKey) return;
    if(e.target.matches('input[type=range]') && e.code.startsWith('Arrow')) return;
    if(e.target.matches('button,input,a') && e.code==='Space' && e.target.matches(':focus-visible')) return;
    if(keys.has(e.code)) {
      e.preventDefault();
      poll();
      held.add(e.code);
      return;
    }
    const command={Digit1:'euclidean',Digit2:'spherical',Digit3:'hyperbolic',Digit4:'product',Digit5:'h2r',Digit6:'nil',Digit7:'sol',Digit8:'sl2',KeyL:SHOW_HOLONOMY?'holonomy':null,KeyJ:'wavefront',KeyG:'guide',KeyF:'repeat',KeyX:'axis',KeyC:'corner',KeyT:'reverse',KeyP:'place',KeyV:'explore',KeyR:'reset',Space:'drop',KeyH:'here',Slash:'help'}[e.code];
    if(command) {
      e.preventDefault();
      if(!e.repeat) actions.command(command);
    }
  });
  document.addEventListener('keyup',e=>{
    if(!held.has(e.code)) return;
    poll();
    held.delete(e.code);
  });
  canvas.addEventListener('pointerdown',e=>{
    if(active || e.button!==0) return;
    canvas.focus({preventScroll:true});
    canvas.setPointerCapture(e.pointerId);
    active={id:e.pointerId,x:e.clientX,y:e.clientY,dismiss:actions.dismiss(),dragging:false};
  });
  function dragTo({clientX:x,clientY:y}) {
    if(x===active.x && y===active.y) return;
    if(!active.dragging) {
      // Keep the original grab pixel through small click/tap movements.
      if(Math.hypot(x-active.x,y-active.y)<4) return;
      active.dragging=true;
      canvas.classList.add('dragging');
      actions.hover(null);
    }
    actions.drag(active,x,y);
    active.x=x;
    active.y=y;
  }
  canvas.addEventListener('pointermove',e=>{
    if(!active) {
      if(e.pointerType!=='touch') actions.hover({x:e.clientX,y:e.clientY});
      return;
    }
    if(e.pointerId===active.id) dragTo(e);
  });
  canvas.addEventListener('pointerup',e=>{
    if(e.pointerId!==active?.id) return;
    // The browser may coalesce the last move into the release event.
    dragTo(e);
    const touch=e.pointerType==='touch';
    if(!active.dragging && !active.dismiss) actions.click(e.clientX,e.clientY,touch);
    endDrag(touch ? null : {x:e.clientX,y:e.clientY});
  });
  for(const name of ['pointercancel','lostpointercapture']) {
    canvas.addEventListener(name,e=>{if(active?.id===e.pointerId) endDrag();});
  }
  canvas.addEventListener('pointerleave',()=>{ if(!active) actions.hover(null); });
  canvas.addEventListener('wheel',e=>{
    if(e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    actions.scroll(clamp(e.deltaY * (e.deltaMode===1?16:e.deltaMode===2?500:1),-300,300));
  },{passive:false});

  // Integrate up to key transitions too, even when a short press lies
  // entirely between animation frames on a slower device.
  poll.reset=reset;
  return poll;
  function poll() {
    const now=performance.now();
    const dt=clamp((now-last)/1000,0,.35);
    last=now;
    if(!dt || (!held.size && !lifts.size && !move.x && !move.y && !look.x && !look.y)) return;
    const right=axis(held,'KeyD','KeyA')+move.x;
    const forward=axis(held,'KeyW','KeyS')-move.y;
    const lift=axis(held,'KeyE','KeyQ')+axis(lifts,0,1);
    const yaw=axis(held,'ArrowRight','ArrowLeft')*1.6+look.x*2;
    const pitch=axis(held,'ArrowUp','ArrowDown')*1.6-look.y*2;
    if(yaw || pitch) actions.rotate(yaw*dt,pitch*dt);
    if(right || forward || lift) {
      const boost=held.has('ShiftLeft') || held.has('ShiftRight');
      const step=dt*speed()*(boost?3:1)/Math.max(1,Math.hypot(right,forward,lift));
      actions.move({right:right*step,lift:lift*step,forward:forward*step});
    }
  };
}
