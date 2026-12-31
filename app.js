import {sphericalDivisions,verticalDivisions} from './geometry/volume/spherical-grid.js';
import {geometries as registry} from './geometry/index.js';
import {defaultTiling,tilings,sphericalTiling} from './geometry/spherical/grids.js';
import {bindTilings} from './ui/spherical.js';
import {readRoute,writeRoute,supportsSurface,SHOW_HOLONOMY} from './core/views.js';
import {createLab} from './experiments/lab.js';
import {radiusFor} from './geometry/depth.js';
import {clamp} from './core/vector.js';
import {fly,interpolate,focusPoint,markerImages} from './core/atlas.js';
import {dragView} from './core/drag.js';
import {Points,pointName} from './core/points.js';
import {palette} from './render/palette.js';
import {Viewport} from './render/viewport.js';
import {prepareIcons,icon} from './ui/icons.js';
import {bindIntroduction} from './ui/introduction.js';
import {bindVR} from './vr/session.js';
import {bindNavigation} from './ui/navigation.js';
import {
  $, bindColors, bindSettings, bindPanels, bindExact, closeColors,
  panel, toast, renderList, cameraReadout, formatPoint
} from './ui/controls.js';

// Keep the selected grid while visiting other geometries. A direct
// spherical link can name a different tiling in its fourth component.
const geometries={...registry};
const route=()=>readRoute(location.hash,geometries);
function linkedTiling() {
  const n=Number(location.hash.split('/')[3]);
  return tilings.some(v=>v.n===n) ? n : defaultTiling;
}
function setTiling(n) {
  geometries.spherical=n===defaultTiling ? registry.spherical :
    {...registry.spherical,...sphericalTiling(n)};
}
let {active,volume,repeating}=route();
if(active==='spherical') setTiling(linkedTiling());
let horizontal=false;
const cells=()=>geometries[active].cells;
const alternate=()=>Boolean(volume && cells().alternateCount && horizontal);
const count=()=>alternate()?cells().alternateCount:cells().count;
const comparisonPose=()=>volume ? (cells().edge ? cells().edge(alternate()) : cells().overview()) : model.corner();
let {model,environment}=geometries[active];
let cornerView=false, priorCamera=null;
const cameras=new Map();
const defaults={grid:true,cubeGuide:false,details:true,guides:true,labels:true,position:true,fov:62,speed:4,viewDepth:Number($('viewDepth').max)};
const settings={...defaults};
const viewport=new Viewport(model,environment,$('world'),$('backdrop'),$('gizmo'),$('film'));
const home=()=>model.home(innerWidth/innerHeight);
let storage;
try {storage=window.localStorage;} catch { /* Session-only mode. */ }
let pointStorage;
try {pointStorage=window.sessionStorage;} catch { /* In-memory points only. */ }
let points=new Points(model,Object.keys(palette),pointStorage);
let pose=home(), motion, pointer, selected, color='mint';
let atHome=true, placing=false, onGrid=false, distance=8, redraw=true;

// Looking down a column needs a wider cone to fit the complete rim.
// Keep the two lens settings independent and restore the flight lens on exit.
let columnLens=false,otherFov=84;
function updateCorner(on) {
  cornerView=on;
  if(!on) priorCamera=null;
  $('corner').checked=on;
  const dual=volume && cells().alternateCount;
  const overview=volume && !cells().edge;
  if(columnLens!==(on && overview)) {
    columnLens=on && overview;
    [settings.fov,otherFov]=[otherFov,settings.fov];
    syncSettings();
    updateDepth();
    viewport.resize(settings.fov);
  }
  const name=overview ? 'Column view' : volume ? 'Edge view' : 'Corner view';
  const label=volume ? count()+' '+cells().plural : geometries[active].count+' squares';
  $('comparison').hidden=!on;
  $('otherAxis').hidden=!dual;
  $('otherAxis').textContent=alternate() ? 'View vertical edge' : 'View horizontal edge';
  $('axisHelp').hidden=!dual;
  $('exitCorner').lastElementChild.textContent=(overview?'':label+' · ')+'Exit '+name.toLowerCase();
  $('cornerName').textContent=name;
  $('compare').textContent=on ? 'Exit '+name.toLowerCase() : name;
  $('compareKey').textContent=name;
  $('compareHelp').textContent=overview
    ? 'Look down through a stack of cells to see how consecutive layers line up.'
    : volume
    ? 'The highlighted rays mark the faces meeting along an edge.'+(dual ? ' Press X to switch edges.' : '')
    : 'Look straight at a grid corner. Switch spaces to compare how many squares meet there.';
  $('crosshair').classList.toggle('corner',on);
}
function setPose(next,automated=false) {
  if(!automated) {
    motion=null;
    if(cornerView) updateCorner(false);
  }
  atHome=false;
  pose=next;
  viewport.invalidate();
  redraw=true;
}
function transition(target,reset=false) {
  motion={source:pose,target,start:performance.now(),reset};
  if(target.address!==pose.address || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    setPose(target);
    atHome=reset;
  }
}
function resize() {
  if(atHome && !cornerView) pose=home();
  viewport.resize(settings.fov);
  redraw=true;
}
function setMode(place,experiment=null) {
  const initial=experiment && !$('inspector').hidden && !selected?.copy ? selected : null;
  lab.activate(experiment,initial);
  placing=place;
  $('world').classList.toggle('placing',place);
  $('place').setAttribute('aria-pressed',place);
  $('explore').setAttribute('aria-pressed',!place && !experiment);
  $('placement').hidden=!place;
  panel(null);
  closeColors();
  redraw=true;
}
function toggleGrid() {
  onGrid=!onGrid;
  $('onGrid').setAttribute('aria-pressed',onGrid);
  $('distance').hidden=onGrid;
  $('gridInfo').hidden=!onGrid;
  if(onGrid && !settings.grid) $('grid').click();
  redraw=true;
}
function changeDistance(n) {
  distance=clamp(Math.round(n*2)/2,.5,30);
  $('depth').value=distance;
  document.querySelector('output[for=depth]').value=distance;
  redraw=true;
}
function endpoint(x,y) {
  const ray=viewport.lens.ray(x,y);
  if(onGrid && placing) return volume ? cells().hit(pose,ray) : model.gridHit(pose,ray);
  return model.pointAt(pose,ray,distance);
}
function refresh() {
  $('inspector').hidden=true;
  renderList(points,focus,remove,pose.address);
  lab.changeSpace(geometries[active],points.items);
  redraw=true;
}
function add(position,here=false) {
  if(!position && volume) return toast('No cell face in range');
  if(!position) return toast(Math.abs(model.coordinates(model.observerPoint(pose))[2])<1e-8
    ? 'Move off the grid to place a point on it' : 'Aim inside the grid');
  if(!model.pointValid(position)) return toast('Point beyond the numerical range');
  const existing = points.findAt(position,pose.address);
  if(existing) {
    toast('Point '+pointName(existing.id)+' is already here');
    return;
  }
  here ||= model.samePoint(position,model.observerPoint(pose));
  const p=points.add(position,color,pose.address);
  refresh();
  if(here) toast('Marked '+pointName(p.id)+' here. Move away to see it.');
  else if(!points.persistent) toast('Placed '+pointName(p.id)+' for this session');
  else toast('Point '+pointName(p.id)+' placed');
}
function remove(point) {
  points.remove(point.id);
  refresh();
  toast('Point '+pointName(point.id)+' deleted');
}
function focus(point) {
  panel(null);
  updateCorner(false);
  transition(focusPoint(model,pose,point));
}
function inspect(p) {
  selected=p;
  $('inspector').hidden=!p;
  if(p) {
    $('selected').innerHTML=formatPoint(model,p,pose.address);
    $('original').hidden=!p.copy;
    $('remove').hidden=!!p.copy;
    $('remove').title=viewport.repeat ? 'Delete this point and its copies' : 'Delete point';
    $('remove').setAttribute('aria-label',$('remove').title);
  }
  redraw=true;
}
function updatePath() {
  if($('inspector').hidden || !selected) return;
  const paths=markerImages(model,pose,selected);
  const target=paths.find(im=>im.direction[2]>0) || paths[0];
  $('pathLength').textContent=target
    ? (target.long ? 'Long path · ' : 'Distance · ')+target.distance.toFixed(2)+' units'
    : model.range ? 'Outside the local view · Focus to approach' : 'No unique direction here';
}
function changeHistory(key) {
  if(!points[key]()) return;
  refresh();
  toast(key==='undo'?'Undone':'Redone');
}
function updateDepth() {
  const slider=$('viewDepth');
  const reach=radiusFor(geometries[active].repeat,settings.viewDepth);
  const n=sphericalDivisions(settings.viewDepth);
  const subdivided=active==='spherical' && cells().subdivided && settings.cubeGuide;
  const value=Number.isFinite(reach) ? reach.toFixed(1)+' units' :
    'All '+cells().n.toLocaleString('en-US')+' cells';
  document.querySelector('output[for=viewDepth]').value=value;
  slider.setAttribute('aria-valuetext',value);
  let hint='Range for repeated dots. Lower depth for smoother movement.';
  if(active==='spherical') {
    hint=subdivided ? 'Each cube has '+n+' × '+n+' × '+n+' subdivisions. Repeat and On face use the original cubes.'
      : 'Spherical space is finite. Maximum depth shows the entire tiling. Lower it to fade distant edges and copies.';
  } else if(active==='product') {
    hint=n===1 ? 'Increase depth to divide each spherical prism into smaller cells.'
      : 'Each nearby prism is divided into '+n+' × '+n+' × '+verticalDivisions(settings.viewDepth)+' smaller cells. Dots still repeat in the original prisms.';
  } else if(['hyperbolic','h2r','nil','sol','sl2'].includes(active)) {
    hint='Range for repeated dots. Distant cells may be sampled more sparsely. Lower depth for smoother movement.';
  }
  $('depthInfo').textContent=hint;
}
function syncRepeat() {
  const {repeat}=geometries[active];
  viewport.repeat=volume && repeating ? repeat : null;
  lab.syncRepeat(Boolean(viewport.repeat));
  updateDepth();
  $('repeat').hidden=$('repeatBar').hidden=!volume;
  $('repeat').setAttribute('aria-pressed',!!viewport.repeat);
  $('repeatSwitch').checked=!!viewport.repeat;
  $('repeatHint').textContent=viewport.repeat
    ? 'Click or tap a dot to highlight its copies. The list shows originals only.'
    : 'Show a copy of each point in every cell of the 3D tiling.';
  $('repeatMethod').textContent=repeat.explanation;
  viewport.invalidate();
  redraw=true;
}
function saveRoute() {
  const hash=writeRoute(active,volume,repeating,geometries.spherical.cells.n);
  if(hash!==location.hash) {
    try { history.replaceState(null,'',hash); } catch { /* Local files may restrict this. */ }
  }
}
function repeatTip() {
  if(viewport.repeat?.tip && points.items.length) toast(viewport.repeat.tip);
}
function toggleRepeat() {
  const showPoints=!$('points').hidden;
  repeating=!(volume && repeating);
  if(!volume) selectSpace(active,true);
  else {
    inspect(null);
    syncRepeat();
    saveRoute();
  }
  panel(showPoints?'points':null);
  if(!showPoints) repeatTip();
}
function switchSpace(next) {
  if(next!==active) {
    const saved=priorCamera ?? {pose,atHome};
    cameras.set(active,saved);
    active=next;
    ({model,environment}=geometries[next]);
    const old=cameras.get(next);
    points=points.switchTo(model);
    const normal={pose:(!old || old.atHome) ? home() : old.pose,atHome:old?.atHome ?? true};
    priorCamera=cornerView ? normal : null;
    pose=cornerView ? comparisonPose() : normal.pose;
    atHome=cornerView ? false : normal.atHome;
    motion=null;
    selected=null;
    pointer=null;
    Object.assign(viewport,{model,environment});
    resize();
  }
  const info=geometries[next];
  viewport.cells=volume ? info.cells : null;
  syncRepeat();
  const legacy=supportsSurface(info);
  $('surface').hidden=$('helpSurface').hidden=!legacy;
  $('surface').setAttribute('aria-pressed',!volume);
  $('tiling').setAttribute('aria-pressed',volume && settings.grid);
  $('tiling').title=legacy?'Switch to the 3D tiling':'Show or hide cell edges (G)';
  $('guides').parentElement.hidden=volume;
  $('gridType').textContent=volume?'Cell edges':'Reference grid';
  syncTilings(info.cells,volume && active==='spherical');
  updateDetailLabel();
  $('onGrid').lastElementChild.textContent=volume?'On face':'On grid';
  $('gridInfo').textContent=volume?'Place on the first cell face':'Click the grid to place a point';
  updateCorner(cornerView);
  $('geometry').textContent=model.name;
  $('spaceBtn').setAttribute('aria-label',model.name+', choose geometry');
  $('world').setAttribute('aria-label',model.name+'. Drag to turn, WASD to move, Q or E to move down or up in the view. Press ? for controls.');
  document.title='Geometries · '+model.name;
  $('gridName').textContent=volume ? info.cells.name+' · '+info.cells.short : info.surface+' · '+info.angle+'° corners';
  $('gridExplanation').textContent=volume ? info.cells.description : info.description;
  $('movementHelp').textContent=info.movement;
  $('pattern').textContent=model.exampleName;
  $('guideKey').textContent=legacy?'Switch guide':'Show or hide cell edges';
  $('chartHelp').textContent=info.coordinates;
  $('onGrid').hidden=volume ? !info.cells.hit : !model.gridHit;
  for(const btn of $('spaceOptions').children) {
    const entry=geometries[btn.dataset.space];
    btn.setAttribute('aria-pressed',btn.dataset.space===next);
    btn.querySelector('small').textContent=volume || !supportsSurface(entry) ? entry.cells.short : entry.surface+' · '+entry.count+' squares per corner';
  }
  document.body.dataset.space=next;
  bindExact(model,()=>model.observerPoint(pose),p=>add(p));
  closeColors();
  panel(null);
  refresh();
}

function updateDetailLabel() {
  const vertexMode=active==='spherical' && !(cells().subdivided && settings.cubeGuide);
  $('detailType').textContent=vertexMode ? (cells().n===14400 ? 'Parent vertices' : 'Mark vertices')
    : volume ? 'Face subdivisions' : 'Grid subdivisions';
}
function selectTiling(n) {
  panel(null);
  if(!settings.grid) $('grid').click();
  if(n===cells().n) return;
  setTiling(n);
  ({model,environment}=geometries.spherical);
  const preset=points.retile(model);
  motion=pointer=selected=null;
  if(cornerView) {
    if(!preset && priorCamera) priorCamera.atHome=false;
    pose=comparisonPose();
  } else if(atHome && preset) pose=home();
  else atHome=false;
  Object.assign(viewport,{model,environment});
  switchSpace('spherical');
  saveRoute();
}

function selectSpace(next,tiling=volume) {
  if(!supportsSurface(geometries[next])) tiling=true;
  if(tiling!==volume) {
    volume=tiling;
    if(!settings.grid) $('grid').click();
    if(cornerView) pose=comparisonPose();
  }
  switchSpace(next);
  saveRoute();
  repeatTip();
}

function changeAxis() {
  if(!volume || !cells().alternateCount) return;
  if(!cornerView) return showCorner(true);
  horizontal=!horizontal;
  pose=comparisonPose();
  panel(null);
  updateCorner(true);
  viewport.invalidate();
  redraw=true;
}

function showCorner(on) {
  panel(null);
  if(on && !settings.grid) $('grid').click();
  motion=null;
  if(on) {
    priorCamera={pose,atHome};
    pose=comparisonPose();
    atHome=false;
  } else {
    atHome=priorCamera?.atHome ?? true;
    pose=atHome ? home() : priorCamera.pose;
  }
  updateCorner(on);
  viewport.invalidate();
  redraw=true;
}

function command(key) {
  if(Object.hasOwn(geometries,key)) return selectSpace(key);
  switch(key) {
    case 'holonomy': case 'wavefront':
      if(key==='holonomy' && !SHOW_HOLONOMY) break;
      setMode(false,key===lab.active?null:key);break;
    case 'place': case 'explore': setMode(key==='place');break;
    case 'reset': panel(null); updateCorner(false); transition(home(),true); break;
    case 'repeat': toggleRepeat();break;
    case 'guide':
      if(supportsSurface(geometries[active])) selectSpace(active,!volume);
      else $('grid').click();
      break;
    case 'axis': changeAxis();break;
    case 'corner': showCorner(!cornerView); break;
    case 'reverse': panel(null); updateCorner(false); transition(model.reverse(pose)); break;
    case 'undo': case 'redo': changeHistory(key);break;
    case 'drop': if(lab.active) lab.toggle(); else add(endpoint(viewport.lens.cx,viewport.lens.cy));break;
    case 'here': add(model.observerPoint(pose),true);break;
    case 'help': document.querySelector('[data-panel="help"]').click();break;
  }
}

prepareIcons();
for(const el of document.querySelectorAll('[data-holonomy]')) el.hidden=!SHOW_HOLONOMY;
const lab=createLab({focus,toggleRepeat,redraw:()=>{redraw=true;}});
bindPanels();
const syncTilings=bindTilings(selectTiling);
for(const [index,[id,info]] of Object.entries(geometries).entries()) {
  const button=document.createElement('button');
  button.className='space-option';
  button.dataset.space=id;
  button.innerHTML='<span class="space-symbol">'+info.symbol+'</span><span><b>'+info.model.name+
    '</b><small>'+info.cells.short+'</small></span><kbd>'+(index+1)+'</kbd>'+icon('check');
  button.onclick=()=>selectSpace(id);
  $('spaceOptions').append(button);
}
$('corner').onchange=()=>showCorner($('corner').checked);
$('compare').onclick=()=>command('corner');
$('reverse').onclick=()=>command('reverse');
$('exitCorner').onclick=()=>showCorner(false);
$('otherAxis').onclick=changeAxis;
$('repeat').onclick=toggleRepeat;
$('repeatSwitch').onchange=toggleRepeat;
$('surface').onclick=()=>selectSpace(active,false);
$('tiling').onclick=()=>{
  if(!volume) selectSpace(active,true);
  else { panel(null); $('grid').click(); }
};
window.addEventListener('hashchange',()=>{
  const next=route();
  repeating=next.repeating;
  if(next.active==='spherical' && linkedTiling()!==geometries.spherical.cells.n) {
    if(active==='spherical') return selectTiling(linkedTiling());
    setTiling(linkedTiling());
  }
  selectSpace(next.active,next.volume);
});
bindColors(color,c=>{color=c;redraw=true;});
const syncSettings=bindSettings(settings,defaults,key=>{
  if(key==='fov' || key==='defaults') resize();
  updateDetailLabel();
  $('cubeGuide').disabled=!settings.grid;
  updateDepth();
  if(!settings.grid && onGrid) toggleGrid();
  if(!settings.grid && cornerView) updateCorner(false);
  $('tiling').setAttribute('aria-pressed',volume && settings.grid);
  $('details').disabled=!settings.grid;
  viewport.invalidate();
  redraw=true;
});
for(const key of ['explore','place','holonomy','wavefront','undo','redo','reset']) $(key).onclick=()=>command(key);
$('onGrid').onclick=toggleGrid;
$('depth').oninput=e=>changeDistance(e.target.valueAsNumber);
$('clear').onclick=()=>{points.clear();refresh();toast('Points cleared · Undo to restore');};
$('examples').onclick=()=>{points.reset();refresh();command('reset');toast('Example points restored');};
$('focus').onclick=()=>focus(selected);
$('original').onclick=()=>focus(points.items.find(p=>p.id===selected.id));
$('remove').onclick=()=>remove(selected);
$('dismiss').onclick=()=>inspect(null);
document.addEventListener('click',e=>{
  if(e.target.closest('button') && e.detail>0) e.target.closest('button').blur();
  redraw=true;
});
window.addEventListener('resize',resize);
resize();
switchSpace(active);
const actions={
  command,
  move(delta) {
    setPose(fly(model,pose,delta));
  },
  rotate: (yaw,pitch)=>setPose(model.turn(pose,yaw,pitch)),
  drag(gesture,x,y) {
    // Leaving column view restores the flight lens. Pick up the original
    // direction with the old lens and land it using the restored one.
    const initialLens=viewport.lens;
    if(cornerView) updateCorner(false);
    setPose(dragView(gesture,model,pose,viewport.lens,x,y,initialLens));
  },
  hover(pos){pointer=pos;if(placing) redraw=true;},
  dismiss(){
    const open=Boolean(document.querySelector('.panel:not([hidden])'));
    if(open) panel(null);
    if(!$('inspector').hidden) inspect(null);
    return open;
  },
  escape(){
    if(!$('palette').hidden) closeColors();
    else if(!this.dismiss()) {
      if(cornerView) showCorner(false);
      else setMode(false);
    }
  },
  click(x,y,touch) {
    if(lab.active) return lab.choose(viewport.pick(x,y,touch?15:7,false) ?? viewport.pick(x,y,touch?15:7));
    const picked=viewport.pick(x,y,touch?15:7,!placing);
    if(picked) inspect(picked);
    else if(placing) add(endpoint(x,y));
  },
  scroll(delta){
    if(placing && !onGrid) changeDistance(distance+Math.sign(delta)*Math.max(.5,Math.abs(delta)/100));
    else this.move({forward:-delta*.002*settings.speed});
  },
};
const intro=$('intro');
const poll=bindNavigation($('world'),actions,()=>settings.speed);
bindIntroduction(intro,$('openIntro'),storage,{
  onOpen() {
    panel(null);
    closeColors();
    poll.reset();
  },
  onClose(help) {
    if(help) panel('help');
    (help ? $('openIntro') : $('world')).focus({preventScroll:true});
  }
});

// Both renderers use the same scene and undo stack. Only commit the
// tracked camera to the flat view when editing, switching or exiting.
const vr=bindVR($('enterVR'),{
  read:()=>({active,entry:geometries[active],spaces:Object.keys(geometries),pose,points:points.items,
    settings,color,onGrid,distance,repeating,count:Number($('particles').value),trails:$('trails').checked}),
  begin() {
    poll.reset();
    if(cornerView) showCorner(false);
    motion=pointer=null;
    setMode(false);
  },
  change(key,value,head) {
    switch(key) {
      case 'space': setPose(head); selectSpace(value,true); break;
      case 'tiling': setPose(head); selectTiling(value); break;
      case 'reset': setPose(home()); atHome=true; break;
      case 'place': {
        setPose(head);
        if(points.findAt(value,pose.address)) return 'A dot is already here';
        add(value);
        return 'Point '+pointName(points.items.at(-1).id)+' placed';
      }
      case 'undo': {
        const old=points.items;
        changeHistory('undo');
        return old===points.items ? 'No edits to undo' : 'Edit undone';
      }
      case 'grid': $('grid').click(); break;
      case 'repeat': toggleRepeat(); return repeating?'Repeating points':'Original points only';
      case 'color': $('palette').querySelector('[data-key="'+value+'"]').click(); break;
      case 'distance':
        if(onGrid!==(value==='face')) toggleGrid();
        if(!onGrid) changeDistance(value);
        break;
      case 'trails': $('trails').click(); break;
    }
  },
  end(head) {
    poll.reset();
    panel(null);
    setPose(head);
    resize();
  },
  warn:toast
});
$('introVR').onclick=()=>{intro.close();vr.start();};

let displayedAddress;
function draw() {
  if(displayedAddress!==pose.address) {
    displayedAddress=pose.address;
    renderList(points,focus,remove,pose.address);
    if(!$('exact').hidden) $('addByXYZ').click();
    if(!$('inspector').hidden) inspect(selected);
  }
  if(viewport.dirty) cameraReadout(model,pose);
  updatePath();
  // Refresh the hit map before resolving a stationary pointer. This matters
  // when a marker was just added, a camera moved, or a point was undone.
  viewport.updateMarkers(pose,points.items,settings.viewDepth);
  const picked=placing && pointer && viewport.pick(pointer.x,pointer.y,7,false);
  $('crosshair').hidden=Boolean(viewport.pick(viewport.lens.cx,viewport.lens.cy,0));
  const selection=$('inspector').hidden ? null : selected;
  const candidate=placing && pointer && !picked && endpoint(pointer.x,pointer.y);
  const position=candidate && model.pointValid(candidate) ? candidate : null;
  viewport.draw(pose,points.items,settings,selection,position?{position,color,address:pose.address}:null,cornerView ? (volume ? (count() ? 360/count() : 0) : geometries[active].angle) : 0,alternate(),lab);
  redraw=false;
}

function frame(now) {
  if(vr.active) {requestAnimationFrame(frame);return;}
  poll();
  if(motion) {
    const t=clamp((now-motion.start)/420,0,1);
    setPose(t===1?motion.target:interpolate(model,motion.source,motion.target,t*t*(3-2*t)),true);
    if(t===1) {atHome=motion.reset;motion=null;}
  }
  if(lab.tick(now,intro.open)) redraw=true;
  if(redraw) draw();
  requestAnimationFrame(frame);
}
draw();
requestAnimationFrame(frame);
