import {axisColors} from './palette.js';

export function paintCompass(ctx,directions) {
    const axes = directions.flatMap((axis,i) =>
      [1,-1].map(sign => {
        const [x,y,z]=axis.map(n=>n*sign);
        return {x:x*39,y:-y*39,z,positive:sign>0,color:axisColors[i],name:'XYZ'[i]};
      })
    );
    ctx.save();
    ctx.translate(54,54);
    for (const {x,y,positive,color,name} of axes.sort((a,b)=>b.z-a.z)) {
      ctx.globalAlpha=positive?1:.45;
      ctx.strokeStyle=color;
      ctx.lineWidth=positive?2:1.4;
      ctx.beginPath();
      ctx.moveTo(0,0);
      ctx.lineTo(x,y);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x,y,positive?9:4,0,Math.PI*2);
      ctx.fillStyle=positive?color:'#101828';
      ctx.fill();
      if(positive) {
        ctx.fillStyle='#061320';
        ctx.font='bold 11px system-ui';
        ctx.textBaseline='middle';
        ctx.textAlign='center';
        ctx.fillText(name,x,y+.5);
      } else ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle='#d5dfed';
    ctx.beginPath();
    ctx.arc(54,54,3,0,Math.PI*2);
    ctx.fill();
}
