// Each registered geometry owns its mathematics, drawing code and guide.
import { euclidean } from './euclidean/model.js';
import { euclideanEnvironment } from './euclidean/environment.js';
import { spherical, hyperbolic } from './curved/model.js';
import { curvedEnvironment } from './curved/environment.js';

import {flatCells} from './volume/flat.js';
import {hyperbolicCells,sphericalCells} from './volume/quadric.js';
import {product} from './product/model.js';
import {productEnvironment,productCells} from './product/environment.js';

import {flatRepeat,sphericalRepeat,hyperbolicRepeat,prismRepeat} from './repeat/index.js';

import {h2r} from './h2r/index.js';
import {nil} from './nil/index.js';
import {sol} from './sol/index.js';
import {sl2} from './sl2/index.js';

import {hyperbolicTravel} from './travel/hyperbolic.js';
import {h2rTravel,sl2Travel} from './travel/pentagons.js';
import {flatTravel,prismTravel,nilTravel,solTravel} from './travel/translations.js';

function withTravel(entry,travel) {
  return {...entry,model:{...entry.model,travel}};
}

export const geometries = {
  euclidean: {
    repeat:flatRepeat, model:{...euclidean,travel:flatTravel}, cells:flatCells, environment:euclideanEnvironment, symbol:'E³',
    surface:'Flat plane', count:4, angle:90,
    description:'Four squares meet at a corner on the flat plane. Parallel grid lines stay the same distance apart.',
    movement:'Try turning upside down. The grid stays in place as you fly.',
    coordinates:'X and Y locate the foot on the plane. Z is signed height.'
  },
  spherical: {
    repeat:sphericalRepeat, model:spherical, cells:sphericalCells, environment:curvedEnvironment(spherical), symbol:'S³',
    surface:'Great sphere', count:3, angle:120,
    description:'The grid covers a great sphere inside S³. Projecting the six faces of a cube onto it gives three squares per corner. A straight flight returns to its start after 20π units. Press T to see the same points along the longer path, marked with a dotted ring.',
    movement:'At your location or exactly opposite it, a point has no unique direction. Select its row in Points to step back and see it.',
    coordinates:'X and Y are longitude and latitude in arc units. Z is signed height. Use |X| ≤ 10π and |Y|, |Z| ≤ 5π.'
  },
  hyperbolic: {
    repeat:hyperbolicRepeat, model:{...hyperbolic,travel:hyperbolicTravel}, cells:hyperbolicCells, environment:curvedEnvironment(hyperbolic), symbol:'H³',
    surface:'Hyperbolic plane', count:5, angle:72,
    description:'Five squares meet at each corner on the hyperbolic plane. Follow the main edges toward the bright rim. More and more tiles fit into view as the plane recedes. Rays outside the rim never hit it.',
    movement:'Travel as far as you like. View depth controls how far you see the tiling around you.',
    coordinates:'Move X along the base line, Y perpendicularly within the plane, then Z along its normal. Enter a point within 110 units of the local origin.'
  },
  product: {
    repeat:prismRepeat, model:{...product,travel:prismTravel}, environment:productEnvironment, cells:productCells, symbol:'S² × ℝ',
    surface:'Sphere at Z = 0', count:3, angle:120,
    description:'Each height has its own sphere. The grid marks the sphere at height zero. Fly horizontally for 20π units to return to your start. Tilt up and you return above it.',
    movement:'The view shows the shortest spherical path to each point. At the opposite point on the sphere the direction is ambiguous. Use Points to refocus.',
    coordinates:'X and Y are longitude and latitude in arc units. Use |X| ≤ 10π and |Y| ≤ 5π. Z is independent height.'
  },
  h2r:withTravel(h2r,h2rTravel),nil:withTravel(nil,nilTravel),
  sol:withTravel(sol,solTravel),sl2:withTravel(sl2,sl2Travel)
};
