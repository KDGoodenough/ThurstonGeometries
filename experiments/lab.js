import {triangle} from './transport.js';
import {wave} from './wave.js';
import {triangleTrace} from './trace.js';
import {Playback} from './playback.js';
import {pointName} from '../core/points.js';
import {palette} from '../render/palette.js';
import {icon} from '../ui/icons.js';
import {$,toast} from '../ui/controls.js';

const label=p=>pointName(p.id);
const pointChip=p=>'<i style="--color:'+palette[p.color].base+'"></i>'+label(p);
const degrees=a=>(a*180/Math.PI).toFixed(2)+'°';
const laps=ps=>[...ps,ps[0]].map(label).join(' → ');
const advanceOnPick=()=>!matchMedia('(prefers-reduced-motion: reduce)').matches;

export function createLab({focus,toggleRepeat,redraw}) {
  const clock=new Playback();
  const states=new Map();
  let mode=null,entry,items,loop,trace,waves,warning='',repeat=true;
  let index=0,particles=512,trailLength=0;
  const holonomy=()=>mode==='holonomy';
  const need=()=>holonomy()?3:1;
  const state=()=>states.get(entry);
  const picks=()=>state()[mode];
  const ready=()=>Boolean(loop || waves);
  const current=()=>loop?.sample(clock.progress).position ?? picks()[0]?.position;
  function store(chosen) {
    state()[mode]=chosen;
  }
  function changeSpace(next,points) {
    const changed=entry!==next;
    entry=next;items=points;
    if(!states.has(entry)) states.set(entry,{holonomy:[],wavefront:[]});
    let reset=changed;
    for(const key of ['holonomy','wavefront']) {
      const was=state()[key];
      const now=was.filter(p=>points.includes(p));
      if(now.length!==was.length && key===mode) reset=true;
      state()[key]=now;
    }
    if(!mode) return;
    if(reset) rebuild(false);
    else if(!ready()) renderChoice();
  }
  function activate(key,point=null) {
    const before=mode;
    mode=key;
    $('experiment').hidden=!mode;
    $('spaceHint').textContent=mode?'Play / pause':'Place point';
    for(const name of ['holonomy','wavefront']) $(name).setAttribute('aria-pressed',mode===name);
    if(!mode) {
      clock.reset();
      loop=trace=waves=null;
      return;
    }
    if(point && items.includes(point)) store([point]);
    if(before!==mode || point) rebuild(Boolean(point));
  }
  function renderChoice() {
    const chosen=picks();
    $('pickPrompt').textContent=holonomy()
      ? (chosen.length===3?'Change a vertex':'Choose '+(3-chosen.length)+' more '+(chosen.length===2?'point':'points'))
      : 'Choose the wave source';
    if(holonomy() && !chosen.length) $('pickPrompt').textContent='Choose three points in order';
    $('clearPicks').hidden=!chosen.length;
    $('pickOrder').textContent=chosen.map(label).join(' → ');
    $('labChoices').replaceChildren();
    for(const p of items) {
      const button=document.createElement('button');
      button.innerHTML=pointChip(p);
      button.setAttribute('aria-pressed',chosen.includes(p));
      button.setAttribute('aria-label','Point '+label(p));
      button.onclick=()=>choose(p);
      $('labChoices').append(button);
    }
    const example=items.slice(0,3);
    $('quickTriangle').hidden=!(holonomy() && example.length===3 && !chosen.length);
    if(example.length===3) $('quickTriangle').textContent='Try '+laps(example);
    const hint=$('pickHint');
    hint.classList.toggle('error',Boolean(warning));
    hint.textContent=warning || (items.length<need()
      ? 'Use Place point to add '+(need()-items.length)+' more.'
      : holonomy()?'Click labeled dots in the scene or here. The arrow travels back to your first point.'
      :'Click a labeled dot in the scene or here to launch particles in all directions.');
  }
  function displayState() {
    $('labPick').hidden=ready();
    $('trajectory').hidden=!loop;
    $('labFocus').title=loop?'Look toward the moving arrow':'Look toward the wave source';
    $('waveControls').hidden=!waves;
    $('playback').hidden=!ready();
    $('milestones').replaceChildren();
    if(loop) {
      $('routeNames').textContent=laps(picks());
      $('frameTurn').textContent=degrees(loop.angle);
      showAngle();
      for(const value of trace.knots.slice(1,-1)) {
        const tick=document.createElement('i');
        tick.style.left=value*100+'%';
        $('milestones').append(tick);
      }
    } else if(waves) {
      $('sourceName').innerHTML='Source '+pointChip(picks()[0]);
      syncRepeat(repeat);
    } else renderChoice();
    updatePlayback();
    redraw();
  }
  function showAngle() {
    const value=loop.deflection(index);
    $('arrowTurn').textContent=degrees(value);
    $('angleNeedle').setAttribute('transform','rotate('+(-value*180/Math.PI)+' 26 32)');
  }
  function syncRepeat(on) {
    repeat=on;
    $('waveLabel').textContent=on?'Nearby copies emit together':'One source';
    $('waveRepeat').textContent=on?'Isolate source':'Repeat in cells';
  }
  function rebuild(autoplay=true) {
    loop=trace=waves=null;
    warning='';
    clock.reset();
    if(picks().length===need()) {
      try {
        if(holonomy()) {
          loop=triangle(entry,picks().map(p=>p.position));
          trace=triangleTrace(entry,loop);
        } else waves=wave(entry,picks()[0].position,particles);
        clock.reset(loop ? 10 : waves.maxRadius/2,autoplay && advanceOnPick());
      } catch(error) {
        loop=trace=waves=null;
        warning=error.message;
      }
    }
    displayState();
  }
  function choose(p) {
    if(!p) return;
    if(p.copy) return toast('Choose a labeled original or its letter below');
    if(!items.includes(p)) return;
    const prev=picks();
    if(!holonomy() || ready()) store([p]);
    else if(prev.includes(p)) store(prev.filter(q=>q!==p));
    else store([...prev.slice(0,2),p]);
    rebuild();
  }
  function updatePlayback() {
    if(!ready()) return;
    const button=$('playMotion');
    const action=clock.playing?'Pause':clock.progress===1?'Replay':'Play';
    if(button.title!==action) {
      button.title=action;
      button.setAttribute('aria-label',action);
      button.innerHTML=icon(clock.playing?'pause':'play')+'<span>'+action+'</span>';
    }
    const t=clock.progress;
    let text;
    if(loop) {
      const i=t<trace.knots[1]?0:t<trace.knots[2]?1:2;
      text=t===1?'Complete':label(picks()[i])+' → '+label(picks()[(i+1)%3]);
    } else text='r '+(t*waves.maxRadius).toFixed(2);
    $('timeline').value=Math.round(t*1000);
    $('timeline').setAttribute('aria-valuetext',loop ? text+', '+Math.round(t*100)+'%' : 'Radius '+(t*waves.maxRadius).toFixed(2));
    $('timeLabel').textContent=text;
    $('timeLabel').title=loop?'Current leg of the triangle':'Distance traveled by each particle';
  }
  function toggle() {
    if(!ready()) return toast(holonomy()?'Select three points first':'Select a source first');
    clock.toggle();
    updatePlayback();redraw();
  }
  function seek(t) {
    clock.seek(t);updatePlayback();redraw();
  }
  $('playMotion').onclick=toggle;
  $('timeline').onpointerdown=()=>seek(clock.progress);
  $('timeline').oninput=e=>seek(e.target.valueAsNumber/1000);
  $('rewind').onclick=()=>seek(0);
  $('labSpeed').onchange=e=>{clock.speed=Number(e.target.value);e.target.blur();};
  $('startVector').onchange=e=>{
    index=Number(e.target.value);e.target.blur();
    showAngle();redraw();
  };
  $('clearPicks').onclick=()=>{store([]);rebuild();};
  $('quickTriangle').onclick=()=>{store(items.slice(0,3));rebuild();};
  $('editRoute').onclick=()=>{store([]);rebuild();};
  $('reverseRoute').onclick=()=>{
    const [a,b,c]=picks();
    store([a,c,b]);rebuild();
  };
  $('labFocus').onclick=()=>{
    clock.seek(clock.progress);
    focus({position:current()});
    updatePlayback();redraw();
  };
  $('editSource').onclick=()=>{store([]);rebuild();};
  $('waveRepeat').onclick=toggleRepeat;
  function syncTrails() {
    const on=$('trails').checked,slider=$('trailLength');
    const n=slider.valueAsNumber,full=n===Number(slider.max);
    trailLength=on ? (full ? Infinity : n) : 0;
    $('trailOptions').hidden=!on;
    $('waveLabel').hidden=on;
    const text=full?'Full':n+(n===1?' unit':' units');
    $('trailValue').value=text;
    slider.setAttribute('aria-valuetext',full?'Full path':text);
    redraw();
  }
  $('trails').onchange=syncTrails;
  $('trailLength').oninput=syncTrails;
  syncTrails();
  function setParticles(n) {
    if(Number.isFinite(n)) particles=Math.min(2048,Math.max(1,Math.round(n)));
    $('particleCount').value=$('particles').value=particles;
    if(waves) waves=wave(entry,picks()[0].position,particles);
    redraw();
  }
  $('particles').oninput=e=>setParticles(e.target.valueAsNumber);
  $('particleCount').oninput=e=>{
    const n=e.target.valueAsNumber;
    if(waves && Number.isInteger(n) && n>=1 && n<=2048) {
      particles=n;$('particles').value=n;waves=wave(entry,picks()[0].position,n);redraw();
    }
  };
  $('particleCount').onchange=e=>setParticles(e.target.valueAsNumber);
  $('particleCount').onkeydown=e=>{if(e.key==='Enter') e.target.blur();};
  document.addEventListener('visibilitychange',()=>{clock.last=null;});
  function tick(now,suspended=false) {
    if(suspended) {clock.last=null;return false;}
    if(!mode || document.hidden || !clock.tick(now)) return false;
    updatePlayback();
    return true;
  }
  function draw(ctx,lens,pose,markers,repeated,depth) {
    const active=picks();
    if(waves) waves.draw(ctx,lens,pose,clock.progress*waves.maxRadius,repeated,depth,palette[active[0].color].base,trailLength);
    ctx.save();
    ctx.strokeStyle='#e2f7ff';ctx.lineWidth=1.8;
    for(const m of markers) {
      if(m.point.copy || !active.includes(m.point)) continue;
      ctx.beginPath();ctx.arc(m.x,m.y,m.radius+5,0,Math.PI*2);ctx.stroke();
    }
    ctx.restore();
    trace?.draw(ctx,lens,pose,clock.progress,index);
  }
  return {changeSpace,activate,choose,tick,toggle,draw,syncRepeat,get active(){return mode;}};
}
