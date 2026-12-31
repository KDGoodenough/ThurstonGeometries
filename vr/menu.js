import {tilings} from '../geometry/spherical/grids.js';
import {radiusFor} from '../geometry/depth.js';
import {palette} from '../render/palette.js';

const instructions=[
  ['Left stick','Fly forward, back or sideways'],
  ['Right stick','Lift up/down · hold sideways to turn'],
  ['Right trigger','Place a dot at the tip of the ray'],
  ['Left trigger','Send a wave where you point'],
  ['A  /  B','Repeat dots  /  geometry menu'],
  ['X  /  Y','Undo edit  /  reset view']
];

const on=value=>value?'On':'Off';
export function rows(state,scale) {
  const {active,entry,settings,repeating,onGrid,distance,color,trails}=state;
  const options=[['space','Geometry',entry.model.name]];
  if(active==='spherical') options.push(['tiling','Spherical grid',tilings.find(t=>t.n===entry.cells.n).label]);
  const depth=state.vrDepth ?? settings.viewDepth;
  const range=radiusFor(entry.repeat,depth);
  const reach=Number.isFinite(range) ? +range.toFixed(1)+' units'+(depth===4?' · Max':'') : 'All cells';
  return options.concat([
    ['depth','View depth',reach],
    ['scale','World scale',scale+(scale===1?' unit':' units')+' per metre'],
    ['grid','Cell edges',on(settings.grid)],
    ['repeat','Repeat points',on(repeating)],
    ['distance','Place dots',onGrid?'On first face':distance+(distance===1?' unit':' units')+' away'],
    ['color','Dot colour',palette[color].name],
    ['trails','Wave trails',on(trails)],
    ['help','Controller guide',''],
    ['exit','Exit VR','']
  ]);
}

const ink='#f3f7ff',muted='#b6c8e5',mint='#78f5dd';
function sheet(height) {
  const canvas=document.createElement('canvas');
  canvas.width=1200;
  canvas.height=height;
  const ctx=canvas.getContext('2d');
  ctx.textBaseline='middle';
  function box(x,y,w,h,r,fill,stroke) {
    ctx.beginPath();
    ctx.roundRect(x,y,w,h,r);
    ctx.fillStyle=fill;
    ctx.fill();
    if(stroke) {ctx.strokeStyle=stroke;ctx.lineWidth=3;ctx.stroke();}
  }
  function text(value,x,y,size,color=ink,weight=500,align='left') {
    ctx.fillStyle=color;
    ctx.font=weight+' '+size+'px system-ui, sans-serif';
    ctx.textAlign=align;
    ctx.fillText(value,x,y);
  }
  box(3,3,1194,height-6,44,'#0c182ef7','#466481');
  return {canvas,box,text};
}
function paint(mode,items,index,message) {
  if(!mode) {
    const {canvas,text}=sheet(136);
    text(message,600,69,46,mint,600,'center');
    return canvas;
  }
  const guide=mode==='help',h=guide?920:1090;
  const {canvas,box,text}=sheet(h);
  text('G E O M E T R I E S     /     V R',62,62,29,mint,650);
  text(guide?'Explore with your controllers':'Explore',60,135,56,ink,650);
  if(guide) {
    instructions.forEach(([key,label],i)=>{
      const y=243+i*87;
      box(58,y-32,302,64,16,'#1b3851');
      text(key,209,y,37,mint,600,'center');
      text(label,391,y,39);
    });
    text('Change geometry with B, then move the left stick sideways.',600,769,32,muted,450,'center');
    box(300,811,600,74,22,mint);
    text('Press A or a trigger to start',600,849,38,'#062a34',650,'center');
  } else {
    items.forEach(([,label,value],i)=>{
      const y=216+i*68,chosen=i===index;
      if(chosen) box(43,y-32,1114,64,16,'#1c454f','#5bcebd');
      text(label,76,y,39,chosen?mint:ink,chosen?650:500);
      text(value? (chosen?'‹   '+value+'   ›':value):'Select',1120,y,38,chosen?mint:muted,550,'right');
    });
    const hints={
      space:'Move left or right to switch spaces and reset dots.',
      depth:'Applies only in VR. Lower depth draws fewer cells.',
      scale:'A higher value makes the cells feel smaller.',
      trails:'Short trails show the paths behind moving particles.',
      distance:'The ray ends where the dot will be placed.'
    };
    text(hints[items[index][0]] || 'Use A or the right trigger to select.',600,965,32,muted,500,'center');
    text('Left stick   ↑ ↓   choose    /    ← →   change       •       B   resume',600,1032,33,mint,600,'center');
  }
  return canvas;
}

// Keep the card in physical metres, independent of the chosen world scale.
// Transform its head-relative center through each eye's inverse *rigid*
// transform. An identical screen overlay in both eyes would sit at infinity.
function center(head,inverse,y) {
  const position=[0,1,2].map(i=>head[12+i]+y*head[4+i]-1.55*head[8+i]);
  return [0,1,2].map(i=>(i===2?-1:1)*(inverse[i]*position[0]+inverse[4+i]*position[1]+
    inverse[8+i]*position[2]+inverse[12+i]));
}

export class Menu {
  constructor() {
    this.mode='help';
    this.index=0;
    this.until=0;
  }
  show(message,now) {this.message=message;this.until=now+1550;}
  prepare(state,scale,now) {
    if(!this.mode && now>=this.until) {this.card=null;return;}
    const items=this.mode==='menu'?rows(state,scale):[];
    const key=JSON.stringify([this.mode,this.index,items,this.message]);
    if(key!==this.key || !this.card) {
      this.card=paint(this.mode,items,this.index,this.message);
      this.key=key;
    }
  }
  draw(renderer,head,view) {
    if(!this.card) return;
    const width=this.mode?1.72:1.04;
    const at=center(head,view.transform.inverse.matrix,this.mode?0:-.48);
    renderer.billboard(this.card,at,width,width*this.card.height/this.card.width);
  }
}
