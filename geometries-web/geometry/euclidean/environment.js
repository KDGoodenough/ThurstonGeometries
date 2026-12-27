import {frame} from './model.js';
import {paintSky} from './sky.js';
import {finishBackground} from '../../render/film.js';
import {paintGrid, paintGuide} from './grid.js';
import {paintCompass} from '../../render/compass.js';

export const euclideanEnvironment = {
  background(ctx,pose,lens,settings) {
    const basis=frame(pose);
    paintSky(ctx,pose,basis,lens);
    if(settings.grid) paintGrid(ctx,pose,basis,lens,settings.details);
  },
  overlay: finishBackground,
  guides(ctx,pose,lens,points,ghost) {
    const basis = frame(pose);
    for(const point of points) paintGuide(ctx,pose,basis,lens,point);
    if(ghost) paintGuide(ctx,pose,basis,lens,ghost,true);
  },
  compass(ctx,pose) {
    paintCompass(ctx,[[1,0,0],[0,1,0],[0,0,1]].map(frame(pose).local));
  }
};
