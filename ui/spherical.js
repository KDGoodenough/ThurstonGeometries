import {tilings} from '../geometry/spherical/grids.js';
import {icon} from './icons.js';
import {$} from './controls.js';

// Schlegel diagrams of a cell, viewed through its front face.
const shapes={
  tetrahedra:'M16 3 2 27H30Z M16 18 2 27 M16 18V3 M16 18 30 27',
  cubes:'M3 9 16 2 29 9V23L16 30 3 23Z M3 9 16 16 29 9 M16 16V30',
  octahedra:'M16 2 2 15 16 30 30 15Z M2 15 16 20 30 15 M16 2V30',
  chambers:'M16 3 2 27H30Z M16 18 2 27 M16 18V3 M16 18 30 27 M9 15 16 18 23 15 M16 18V27',
  dodecahedra:'M16 1 25 4 31 12 30 21 24 29 16 31 8 29 2 21 1 12 7 4Z M16 7 25 14 21 23 11 23 7 14Z M16 1V7 M25 14 31 12 M21 23 24 29 M11 23 8 29 M7 14 1 12'
};
export function bindTilings(select) {
  for(const {n,plural,circles,label} of tilings) {
    const button=document.createElement('button');
    button.className='space-option';
    button.dataset.tiling=n;
    const shape=n===14400 ? 'Subdivided 600-cell' : plural[0].toUpperCase()+plural.slice(1);
    const note=circles ? circles+' great circles' : 'Turns at vertices';
    button.innerHTML='<span class="space-symbol"><svg aria-hidden="true" viewBox="-1 -1 34 34"><path d="'+shapes[plural]+'"/></svg></span>'+
      '<span><b>'+label+'</b><small>'+shape+' · '+note+'</small></span>'+icon('check');
    button.onclick=()=>select(n);
    $('gridOptions').append(button);
  }
  return (cells,visible)=>{
    $('gridBtn').hidden=!visible;
    $('tilingText').hidden=visible;
    $('cubeGuideRow').hidden=!visible || !cells.subdivided;
    if(!visible) return;
    $('gridLabel').textContent=cells.n===14400 ? '14,400' : cells.label;
    $('gridBtn').setAttribute('aria-label',cells.label+', choose spherical tiling');
    for(const button of $('gridOptions').children) {
      button.setAttribute('aria-pressed',Number(button.dataset.tiling)===cells.n);
    }
  };
}
