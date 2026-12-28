import {deepHorizon,lieDepth} from '../depth.js';
import {paintCompass} from '../../render/compass.js';
import {finishBackground} from '../../render/film.js';
import {R,lookup,farLookup} from './geodesic.js';
import {model,local} from './model.js';
import {layer,planar,L,H,hit} from './lattice.js';

export const environment={
  fitWidth:true,overlay:finishBackground,
  compass(ctx,pose) {paintCompass(ctx,model.chartAxes(pose));}
};

const cache=new WeakMap();

// The observer's position determines projected log vectors. Keep them
// during pure turns, which only change the final camera transformation.
function mesh(eye,details,depth) {
  const radius=deepHorizon(depth,1.85,model.range/R,lieDepth/R),bound=Math.cosh(radius);
  const full=Math.min(radius,model.range/R),dense=Math.cosh(full);
  const fade=d=>Math.max(0,1-(d/radius)**1.55)**1.5;
  const edges=[],nodes=[];
  const project=(x,y,z)=>{
    const a=Math.exp(z);
    const lower=Math.cosh(z)+(x*x/a+y*y*a)/2;
    if(lower>bound) return null;
    const p=lower<=dense ? lookup([x,y,z],true) : farLookup([x,y,z]);
    if(!p) return null;
    const alpha=fade(Math.hypot(...p));
    return alpha<.005 ? null : {p,alpha};
  };
  function line(n,point,minor) {
    let last=null;
    for(let i=0;i<=n;i++) {
      const current=point(i/n);
      if(last && current) {
        const alpha=(last.alpha+current.alpha)*(minor ? .13 : .49);
        if(alpha>.012) edges.push({a:last.p,b:current.p,alpha,minor});
      }
      last=current;
    }
  }

  // At both ends of a layer draw the integer lines of its lattice
  // coordinates. Each interface carries the grids from BOTH sides.
  // Clip each whole line in centered coordinates before sampling it.
  function grid(k,z,minor) {
    const height=Math.cosh(z);
    const d2=2*((minor ? dense : bound)-height);
    if(d2<=0) return;
    const [u,v]=layer(eye,k),a=Math.exp((k*H-eye[2])/R);
    const q=Math.exp(-z/2);
    const axes=[[1,0],[0,1]].map(([i,j])=>{
      const [x,y]=planar(i,j);
      return [x*a*q/R,y/a/q/R];
    });
    for(const i of [0,1]) {
      const [x,y]=axes[i],length=Math.hypot(x,y);
      const step=(L/R)**2/length;
      const center=i===0?v:u;
      const extent=Math.sqrt(d2)/step;
      for(let j=Math.ceil(center-extent);j<=center+extent;j++) {
        const offset=(i===0?1:-1)*step*(j-center);
        // Preserve the full local grid. At distance continue selected
        // integer rows, with larger steps along those receding lines.
        const span=Math.sqrt(Math.max(0,d2-offset**2));
        const half=depth<=2 ? span : Math.sqrt(Math.max(0,2*(dense-height)-offset**2));
        const sample=along=>project((x*along-y*offset)/(length*q),(y*along+x*offset)*q/length,z);
        if(half>0) line(Math.ceil(2*half*(minor?4:7)),t=>sample((2*t-1)*half),minor);
        if(!minor && span>half && j%8===0) {
          const n=Math.ceil((span-half)*1.6);
          for(const sign of [-1,1]) line(n,t=>sample(sign*(half+t*(span-half))),false);
        }
      }
    }
  }
  const height=eye[2]/H;
  for(let k=Math.ceil(height-radius*R/H-.5);k<=height+radius*R/H+.5;k++) {
    for(const offset of [-.5,.5]) grid(k,(k+offset-height)*H/R,false);
    if(details) grid(k,(k-height)*H/R,true);
  }

  // All layers have exactly the same corner set. The vertical edges
  // therefore continue through the seams. Draw each column only once.
  const [u,v,w]=layer(eye);
  const a=Math.exp(-w*H/R);
  // (1+x²)(1+y²) <= cosh²(radius) implies x²+y² <= sinh²(radius).
  // Outside the dense region only use every fourth lattice column.
  const extent=Math.sinh(radius)*Math.max(a,1/a)*R/L;
  const close=Math.sinh(full)*Math.max(a,1/a)*R/L;
  for(let i=Math.ceil(u-extent);i<=u+extent;i++) for(let j=Math.ceil(v-extent);j<=v+extent;j++) {
    const distant=((i|j)&3)===0;
    if(!distant && (Math.abs(i-u)>close || Math.abs(j-v)>close)) continue;
    const [X,Y]=planar(i-u,j-v),x=X*a/R,y=Y/a/R;
    // Minimize ((1+y²) exp(z)+(1+x²) exp(-z))/2 in z to cull columns.
    const A=1+x*x,B=1+y*y;
    if(A*B>bound*bound) continue;
    const center=.5*Math.log(A/B),span=Math.acosh(bound/Math.sqrt(A*B));
    const half=depth<=2 ? span : A*B<=dense*dense ? Math.acosh(dense/Math.sqrt(A*B)) : 0;
    if(span>half && distant) {
      const n=Math.ceil((span-half)*3);
      for(const sign of [-1,1]) line(n,t=>project(x,y,center+sign*(half+t*(span-half))),false);
    }
    if(!half && depth>2) continue;
    line(Math.max(1,Math.ceil(14*half)),t=>project(x,y,center+(2*t-1)*half),false);
    for(let k=-3;k<=3;k++) {
      const z=(k+.5-w)*H/R;
      if(Math.abs(z-center)>half) continue;
      const point=project(x,y,z);
      if(point) nodes.push(point);
    }
  }
  return {edges,nodes,details,depth};
}

export const cells={
  tint:'#ff92bd',name:'Sol lattice',short:'Stacked cells',plural:'cells',count:0,edge:null,
  description:'All cells have the same shape in Sol. The angles between their walls change with height. Press C to look down and see how one layer’s grid cuts across the next.',
  hit,
  overview() {
    return {position:[...planar(.5,.5),6.1],frame:[[1,0,0],[0,1,0],[0,0,-1]]};
  },
  draw(pose,wire,details,depth=1) {
    let patch=cache.get(pose.position);
    if(!patch || patch.details!==details || patch.depth!==depth) {
      patch=mesh(pose.position,details,depth);
      cache.set(pose.position,patch);
    }
    let previous,last;
    for(const {a,b,alpha,minor} of patch.edges) {
      const start=a===previous ? last : local(pose,a);
      last=local(pose,b);
      previous=b;
      if(start[2]>0 || last[2]>0) wire.edge(start,last,alpha,minor,false);
    }
    for(const {p,alpha} of patch.nodes) wire.node(local(pose,p),alpha);
  }
};
