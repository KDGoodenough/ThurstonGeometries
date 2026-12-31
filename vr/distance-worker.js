import {geometries} from '../geometry/index.js';
import {buildField} from './field.js';

// Preserve the seed objects between frames. The orbit builders cache
// expensive tiling data by position identity, especially in H³.
let points=[];
self.onmessage=({data})=>{
  const {active,grid,depth,repeating,pose,lens}=data;
  if(data.points) points=data.points;
  const state={active,entry:geometries[active],points,repeating,settings:{grid,viewDepth:depth}};
  const field=buildField(state,pose,lens);
  self.postMessage(field,[field.lines.buffer,field.dots.buffer]);
};
