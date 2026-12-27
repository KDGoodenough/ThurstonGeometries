// The hyperbolic plane subtends a circular cap on the sky. A spherical
// equator fills the whole sky, so the violet band only indicates direction.
const palettes = {
  sphere:[[9,8,25],[27,19,59],[82,45,158],[90,69,144]],
  hyperbolic:[[4,13,22],[10,34,52],[7,77,97],[21,84,108]],
};
function colors(stops) {
  const values=[];
  for(let i=0;i<512;i++) {
    const d=i/511;
    const layer=[1,Math.exp(-5*d*d),Math.exp(-28*d*d),.6*Math.exp(-300*d*d)];
    values.push([0,1,2].map(channel=>Math.min(255,Math.round(stops.reduce((s,c,j)=>s+layer[j]*c[channel],0)))));
  }
  return values;
}
const violet=colors(palettes.sphere), teal=colors(palettes.hyperbolic);
let buffer;
const samples = new Map();

function prepare(lens) {
  const canvas=document.createElement('canvas');
  const scale=Math.min(1,370/Math.max(lens.width,lens.height));
  const w=canvas.width=Math.ceil(lens.width*scale);
  const h=canvas.height=Math.ceil(lens.height*scale);
  const context=canvas.getContext('2d',{alpha:false});
  const image=context.createImageData(w,h);
  const directions=new Float32Array(w*h*3);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    directions.set(lens.ray((x+.5)*lens.width/w,(y+.5)*lens.height/h),3*(w*y+x));
  }
  return {lens,canvas,context,image,directions};
}

export function paintAtmosphere(ctx,pose,lens,model) {
  if(buffer?.lens!==lens) buffer=prepare(lens);
  const {image,context,canvas,directions}=buffer;
  const sphere=model.k===1;
  const z=pose.position[2];
  const normal=pose.frame.map(axis=>axis[2]);
  const sign=z>=0 ? 1 : -1;
  const length=Math.hypot(...normal);
  const [a,b,c]=normal.map(x=>sign*x/Math.max(1e-10,length));
  const rim=sphere ? 0 : Math.abs(z)/length;
  const table=sphere ? violet : teal;
  const data=image.data;
  const width=sphere ? .94 : .92/(length*length);
  const strength=sphere ? .8*Math.min(1,length*2) : 1;
  for(let i=0,j=0;i<data.length;i+=4,j+=3) {
    const altitude=a*directions[j]+b*directions[j+1]+c*directions[j+2];
    const d=(altitude+rim)/width;
    const rgb=table[Math.min(511,Math.floor(Math.abs(d)*511))];
    for(let k=0;k<3;k++) data[i+k]=table[511][k]+(rgb[k]-table[511][k])*strength;
    data[i+3]=255;
  }
  context.putImageData(image,0,0);
  ctx.drawImage(canvas,0,0,lens.width,lens.height);
  // Spherical specks are fixed on S³. Hyperbolic specks are ideal directions.
  if(!samples.has(model)) samples.set(model,Array.from({length:2600},(_,i)=>{
    const angle=i*2.39996323, z=1-(2*i+1)/2600, s=Math.sqrt(1-z*z);
    const t=sphere ? Math.sin(i*17.134)*1.3 : 1;
    return [s*Math.cos(angle),s*Math.sin(angle),z,t];
  }));
  const stars=samples.get(model);
  ctx.fillStyle='#cee5ff';
  for(let i=0;i<stars.length;i++){
    const dir=model.camera(pose,stars[i]);
    if(dir[2]<=0) continue;
    const q=lens.project(dir);
    if(!q || !lens.contains(q)) continue;
    const d=Math.hypot(...dir);
    if(!sphere && (d>2 || (a*dir[0]+b*dir[1]+c*dir[2])/d < -rim)) continue;
    ctx.globalAlpha=(.15+(i%17)/36)*(sphere ? 1 : Math.min(1,2-d));
    const r=.55+(i%11)*.082;
    ctx.fillRect(q.x,q.y,r,r);
  }
  ctx.globalAlpha=1;
}
