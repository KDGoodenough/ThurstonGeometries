import {paintCompass} from '../../render/compass.js';
import {finishBackground} from '../../render/film.js';
import {model} from './model.js';
import {cells} from './cells.js';
import {repeat} from './lattice.js';

export const nil={
  model,cells,repeat,symbol:'Nil',
  environment:{
    fitWidth:true,overlay:finishBackground,
    compass(ctx,pose) {paintCompass(ctx,model.chartAxes(pose));}
  },
  description:'A level path tracing a square in X and Y returns to those coordinates at a different height. Reverse the path to reverse the height change.',
  movement:'Tilted flights spiral. Dots use the shortest path. Directly above or below by more than 16π units, many paths tie. Focus steps sideways to reveal the dot.',
  coordinates:'X and Y locate a column. A level step along Y changes Z by X times the step divided by 8. The compass shows level directions. Use |X| and |Y| ≤ 100,000 and |Z| ≤ 10⁹.'
};
