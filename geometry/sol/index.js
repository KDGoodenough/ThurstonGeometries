import {model} from './model.js';
import {environment,cells} from './environment.js';
import {repeat} from './lattice.js';
import {lieDepth} from '../depth.js';

export const sol={
  model:{...model,gridHit:cells.hit},cells,repeat,environment,symbol:'Sol',
  description:'At higher Z, a fixed X interval feels shorter and a fixed Y interval feels longer. Rising or descending can shorten a journey sideways.',
  movement:`Your axes travel with you. Q and E follow your local vertical. You can see saved points up to ${lieDepth} units away. At greater depths the grid and repeated dots are sampled more sparsely. Select a distant point in Points to move near it.`,
  coordinates:'X and Y measure horizontal offsets at Z = 0. Z is height. For numerical accuracy use |X| and |Y| ≤ 1,000,000 and |Z| ≤ 112.'
};
