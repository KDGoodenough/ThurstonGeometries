import {locate} from '../core/atlas.js';
import {icon} from './icons.js';
import {axisColors,palette} from '../render/palette.js';
import {pointName} from '../core/points.js';

export const $=id=>document.getElementById(id);
const fmt = x => Math.abs(x)<.005 ? '0.00' : x.toFixed(2);
export function formatPoint(model,point,address) {
  const local=locate(model,point,address);
  const coordinates=local && (model.pointValid(local) || point.copy)
    ? '('+model.coordinates(local).map(fmt).join(', ')+')' : 'Visit distant point';
  return '<span class="point-tag"><i style="--color:'+palette[point.color].base+'"></i>'+(point.copy?'Copy of ':'')+pointName(point.id)+'</span><span class="xyz">'+coordinates+'</span>';
}
export function cameraReadout(model,pose) {
  const coords=model.coordinates(model.observerPoint(pose));
  const parent=$('coords');
  parent.toggleAttribute('data-local',pose.address!==undefined);
  if(parent.childElementCount!==coords.length) {
    parent.replaceChildren();
    for(const [i,name] of model.axes.entries()) {
      const row=document.createElement('span');
      const axis=document.createElement('b');
      axis.style.color=axisColors[i];
      axis.textContent=name;
      row.append(axis,document.createTextNode(''));
      parent.append(row);
    }
  }
  coords.forEach((v,i)=>{
    const text=parent.children[i].lastChild;
    const value=fmt(v);
    if(text.nodeValue!==value) text.nodeValue=value;
  });
}
let toastId;
export function toast(message) {
  clearTimeout(toastId);
  $('toast').textContent=message;
  $('toast').hidden=false;
  toastId=setTimeout(()=>$('toast').hidden=true,1800);
}
export function panel(id) {
  document.querySelectorAll('[data-panel]').forEach(btn=>{
    const visible=btn.dataset.panel===id;
    $(btn.dataset.panel).hidden=!visible;
    btn.setAttribute('aria-expanded',visible);
  });
  $('inspector').hidden=true;
  $('toast').hidden=true;
}
export function bindPanels() {
  document.querySelectorAll('[data-panel]').forEach(btn=>{
    btn.onclick=()=>panel($(btn.dataset.panel).hidden?btn.dataset.panel:null);
  });
  document.querySelectorAll('[data-close]').forEach(btn=>btn.onclick=()=>panel(null));
  $('fullscreen').hidden=!document.fullscreenEnabled;
  $('fullscreen').onclick=async()=>{
    try {
      if(document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {toast('Full screen is unavailable here');}
  };
  document.addEventListener('fullscreenchange',()=>{
    const full=Boolean(document.fullscreenElement);
    const btn=$('fullscreen');
    btn.innerHTML=icon(full?'collapse':'expand');
    btn.title=full?'Exit full screen':'Full screen';
    btn.setAttribute('aria-label',btn.title);
  });
}
export function bindColors(initial,onChange) {
  function choose(key) {
    onChange(key);
    $('color').style.setProperty('--color',palette[key].base);
    $('color').setAttribute('aria-label','Point color, '+palette[key].name);
    for(const btn of $('palette').children) btn.setAttribute('aria-pressed',btn.dataset.key===key);
    closeColors();
  }
  for(const [key,{name,base}] of Object.entries(palette)) {
    const btn=document.createElement('button');
    btn.dataset.key=key;
    btn.title=name;
    btn.setAttribute('aria-label',name);
    btn.style.setProperty('--color',base);
    btn.innerHTML='<i class="swatch">'+icon('check')+'</i>';
    btn.onclick=()=>choose(key);
    $('palette').append(btn);
  }
  choose(initial);
  $('color').onclick=()=>{
    $('palette').hidden=!$('palette').hidden;
    $('color').setAttribute('aria-expanded',!$('palette').hidden);
  };
  document.addEventListener('pointerdown',e=>{if(!e.target.closest('#color,#palette')) closeColors();});
}
export function closeColors() {
  $('palette').hidden=true;
  $('color').setAttribute('aria-expanded','false');
}
export function renderList(points,focus,remove,address) {
  $('count').textContent=$('total').textContent=points.items.length;
  $('list').replaceChildren();
  $('pointStatus').textContent=points.persistent?'Switching geometry resets your points.':'Points reset when you switch geometry or reload.';
  if(!points.items.length) $('list').innerHTML='<p>No points yet. Use Place point or enter coordinates below.</p>';
  for(const point of points.items) {
    const row=document.createElement('div');
    row.className='list-item';
    const name=pointName(point.id);
    row.innerHTML='<button class="target" title="Look at '+name+'">'+formatPoint(points.model,point,address)+icon('focus')+'</button>'+
      '<button class="icon-btn danger" title="Delete '+name+'" aria-label="Delete '+name+'">'+icon('trash')+'</button>';
    row.firstElementChild.onclick=()=>focus(point);
    row.lastElementChild.onclick=()=>remove(point);
    $('list').append(row);
  }
  $('clear').disabled=!points.items.length;
  $('undo').disabled=!points.undoStack.length;
  $('redo').disabled=!points.redoStack.length;
}
export function bindExact(model,here,add) {
  if(!$('exact').hidden) $('addByXYZ').click();
  $('fields').replaceChildren();
  for(const [i,name] of model.axes.entries()){
    const label=document.createElement('label');
    label.style.color=axisColors[i];
    label.textContent=name;
    const input=document.createElement('input');
    input.type='number';
    input.value=0;
    input.min=-1e12;
    input.max=1e12;
    input.step='any';
    input.required=true;
    input.name=name;
    label.append(input);
    $('fields').append(label);
  }
  $('addByXYZ').onclick=()=>{
    const form=$('exact');
    form.hidden=!form.hidden;
    $('addByXYZ').setAttribute('aria-expanded',!form.hidden);
    $('addByXYZ').innerHTML=form.hidden?icon('plus')+'Add by coordinates':icon('close')+'Cancel';
    if(!form.hidden) {
      form.elements[0].select();
      form.scrollIntoView({block:'nearest'});
    }
  };
  $('useHere').onclick=()=>model.coordinates(here()).forEach((n,i)=>$('exact').elements[i].value=n);
  $('exact').onsubmit=e=>{
    e.preventDefault();
    const position=model.fromCoordinates(model.axes.map((_,i)=>$('exact').elements[i].valueAsNumber));
    if(!model.pointValid(position)) return toast('Outside this geometry’s coordinate range');
    add(position);
    $('addByXYZ').click();
    $('list').scrollTop=$('list').scrollHeight;
  };
}

export function bindSettings(settings,defaults,onChange) {
  function sync(){
    for(const [id,v] of Object.entries(settings)) {
      const input=$(id);
      if(input.type==='range'){
        input.value=v;
        if(id!=='viewDepth') document.querySelector('output[for='+id+']').value=v+(id==='fov'?'°':' units/s');
      }else input.checked=v;
    }
    $('location').hidden=!settings.position;
  }
  for(const key of Object.keys(settings)) {
    const input=$(key);
    input.oninput=()=>{
      settings[key]=input.type==='range'?input.valueAsNumber:input.checked;
      sync();
      onChange(key);
    };
  }
  $('defaults').onclick=()=>{Object.assign(settings,defaults);sync();onChange('defaults');};
  sync();
  return sync;
}
