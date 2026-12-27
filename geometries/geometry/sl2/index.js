import {slModel,frame} from './model.js';
import {draw,hit,repeat} from './lattice.js';
import {finishBackground} from '../../render/film.js';
import {paintCompass} from '../../render/compass.js';

export const sl2={
  symbol:'S̃L₂',model:slModel,repeat,
  cells:{
    name:'Lifted pentagons',plural:'prisms',tint:'#eda8f9',count:0,
    short:'Twisting pentagonal prisms',
    description:'Each point records a place in a hyperbolic plane and an unwrapped direction there. Turning that direction moves you vertically. The stacked pentagons carry their own local angle scales, so the rims can be staggered at shared walls.',
    edge:null,overview:()=>({position:[0,0,.74],heading:1.62,pitch:-Math.PI/2}),hit,draw
  },
  environment:{
    fitWidth:true,overlay:finishBackground,
    compass(ctx,pose) {
      const {local}=frame(pose);
      paintCompass(ctx,[[1,0,0],[0,1,0],[0,0,1]].map(local));
    }
  },
  description:'Travel through a hyperbolic plane carrying an unwrapped direction. Tilting your path bends its projection onto the plane.',
  coordinates:'X and Y give a radial displacement on the base, up to 81 units from the origin. Z is the angle in arc units. A full turn adds 18π to Z.',
  movement:'Use Q and E to change the unwrapped angle. Tilt the view and hold W. The projected path bends even though you follow a geodesic. Only one path to each point is shown.'
};
