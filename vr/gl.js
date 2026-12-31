// One WebGL2 context serves both eyes. Camera coordinates in this project
// look along +Z. Apply the sign change once, before the XR projection.
const vertex=`#version 300 es
precision highp float;
uniform mat4 projection;
vec4 project(vec3 p) { return projection*vec4(p.xy,-p.z,1.0); }
`;
const fragment=`#version 300 es
precision highp float;
out vec4 pixel;
`;

const sky=[
  vertex+`
  layout(location=0) in vec2 corner;
  out vec2 ray;
  void main() {
    gl_Position=vec4(corner,0.0,1.0);
    ray=(corner+projection[2].xy)/vec2(projection[0].x,projection[1].y);
  }`,
  fragment+`
  in vec2 ray;
  void main() {
    float glow=1.0/(1.0+1.6*dot(ray,ray));
    pixel=vec4(mix(vec3(.026,.046,.115),vec3(.09,.136,.275),glow),1.0);
  }`
];

// A negative kind denotes an already projected live vertex (ray,
// particles, original dots). Otherwise apply this eye's current change of
// frame to the worker's coordinates before the asymmetric XR projection.
const fieldVertex=vertex+`
uniform int kind;
uniform mat4x3 change;
uniform mat3 rotation;
uniform vec3 offset;
uniform float units;
uniform float curvatureRadius;
vec3 camera(vec4 v,mat3 slope) {
  if(kind<0) return v.xyz;
  vec3 p=v.xyz;
  if(kind==0) p+=offset;
  if(kind==1) {
    p=change*v;
    float r=length(p);
    p*=curvatureRadius*asinh(r)/max(r,1e-12);
  }
  if(kind==2 || kind==3) {
    vec3 b=change*v;
    float r=length(b.xy);
    float t=kind==2 ? atan(r,b.z) : asinh(r);
    p=vec3(b.xy*(curvatureRadius*t/max(r,1e-12)),v.w+offset.z);
  }
  if(kind==4) p+=slope*offset;
  return (rotation*p)/units;
}
`;

// Expand the projected segment into a quad in pixels. Carry pixel distances
// multiplied by clip.w to undo perspective correction in the fragment shader.
// This keeps a stroke's width constant even for a steeply receding edge.
const strokes=[
  fieldVertex+`
  layout(location=0) in vec2 corner;
  layout(location=1) in vec4 a;
  layout(location=2) in vec4 b;
  layout(location=3) in vec4 tint;
  layout(location=4) in float width;
  layout(location=5) in mat3 slopeA;
  layout(location=8) in mat3 slopeB;
  uniform vec2 halfView;
  uniform float clipNear;
  out vec2 xy;
  flat out vec2 extent;
  flat out vec4 color;
  void main() {
    vec3 u=camera(a,slopeA),v=camera(b,slopeB);
    // Cached segments can cross behind the eye as the head turns.
    // Clip before dividing by w or a single edge may cover the viewport.
    if(max(u.z,v.z)<clipNear) {
      gl_Position=vec4(0.,0.,2.,1.);
      return;
    }
    if(u.z<clipNear) u=mix(u,v,(clipNear-u.z)/(v.z-u.z));
    if(v.z<clipNear) v=mix(v,u,(clipNear-v.z)/(u.z-v.z));
    vec4 p=project(u), q=project(v);
    vec2 delta=(q.xy/q.w-p.xy/p.w)*halfView;
    float len=length(delta);
    vec2 tangent=len>0.0001 ? delta/len : vec2(1.0,0.0);
    vec2 normal=vec2(-tangent.y,tangent.x);
    vec4 pos=corner.x<0.0 ? p : q;
    float radius=0.5*width;
    vec2 offset=corner*(radius+0.8);
    pos.xy+=(tangent*offset.x+normal*offset.y)*pos.w/halfView;
    gl_Position=pos;
    xy=(offset+vec2(corner.x>0.0 ? len : 0.0,0.0))*pos.w;
    extent=vec2(len,radius);
    color=tint;
  }`,
  fragment+`
  in vec2 xy;
  flat in vec2 extent;
  flat in vec4 color;
  void main() {
    vec2 p=xy*gl_FragCoord.w;
    p.x-=clamp(p.x,0.0,extent.x);
    float d=length(p)-extent.y;
    float coverage=1.0-smoothstep(-.75,.75,d);
    if(coverage<.012) discard;
    pixel=vec4(color.rgb,color.a*coverage);
  }`
];

// The small solid core writes depth. Its translucent halo must never
// hide another point or an edge, so it gets a separate additive pass.
const beads=[
  fieldVertex+`
  layout(location=0) in vec4 center;
  layout(location=3) in mat3 slope;
  layout(location=1) in vec4 tint;
  layout(location=2) in float radius;
  uniform bool halo;
  uniform float maxPoint;
  out vec4 color;
  out vec2 size;
  void main() {
    float r=min(radius,.5*maxPoint);
    float span=min(halo ? r*6.0 : r*2.0+2.0,maxPoint);
    gl_PointSize=span;
    gl_Position=project(camera(center,slope));
    color=tint;
    size=vec2(r,span);
  }`,
  fragment+`
  in vec4 color;
  in vec2 size;
  uniform bool halo;
  void main() {
    vec2 uv=(gl_PointCoord-.5)*(size.y/size.x);
    float d=length(uv);
    if(halo) {
      float a=.22*(1.0-smoothstep(.72,2.9,d))*smoothstep(.85,1.12,d);
      if(a<.002) discard;
      pixel=vec4(color.rgb,color.a*a);
    } else {
      float edge=(d-1.0)*size.x;
      if(edge>.7) discard;
      float z=sqrt(max(0.0,1.0-d*d));
      float light=max(0.0,dot(vec3(uv,z),vec3(-.4,-.48,.78)));
      float highlight=pow(light,22.0);
      float rim=smoothstep(.82,1.0,d);
      vec3 rgb=color.rgb*(.54+.53*light+.35*rim)+vec3(.64*highlight+.16*rim);
      pixel=vec4(rgb,color.a*(1.0-smoothstep(-.7,.7,edge)));
    }
  }`
];

const panel=[
  vertex+`
  layout(location=0) in vec2 corner;
  uniform vec3 center;
  uniform vec2 dimensions;
  out vec2 uv;
  void main() {
    gl_Position=project(center+vec3(.5*corner*dimensions,0.0));
    uv=corner*vec2(.5,-.5)+.5;
  }`,
  fragment+`
  in vec2 uv;
  uniform sampler2D card;
  void main() { pixel=texture(card,uv); }`
];

function link(gl,sources) {
  const program=gl.createProgram();
  try {
    for(let i=0;i<2;i++) {
      const shader=gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER);
      gl.shaderSource(shader,sources[i]);
      gl.compileShader(shader);
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    return program;
  } catch(e) {
    gl.deleteProgram(program);
    throw e;
  }
}

// Interleaved records are appended without per-item allocations and streamed
// to one reusable buffer per primitive. The same buffers serve either eye.
class Batch {
  constructor(gl,sources,quad,fields,uniforms) {
    if(fields) uniforms.push('kind','change','rotation','offset','units','curvatureRadius');
    this.program=link(gl,sources);
    this.vao=gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    for(const key of ['projection',...uniforms]) this[key]=gl.getUniformLocation(this.program,key);
    this.quad=quad;
    if(quad) {
      gl.bindBuffer(gl.ARRAY_BUFFER,quad);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
    }
    if(!fields) return;
    this.buffer=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
    this.stride=fields.reduce((a,b)=>a+b,0);
    this.data=new Float32Array(this.stride*2048);
    this.count=0;
    this.capacity=0;
    let offset=0;
    fields.forEach((size,i)=>{
      const index=quad ? i+1 : i;
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index,size,gl.FLOAT,false,this.stride*4,offset*4);
      if(quad) gl.vertexAttribDivisor(index,1);
      offset+=size;
    });
  }
  reserve() {
    const start=this.count++*this.stride;
    if(start===this.data.length) {
      const next=new Float32Array(start*2);
      next.set(this.data);
      this.data=next;
    }
    return start;
  }
  bind(gl,matrix) {
    gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.projection,false,matrix);
    gl.bindVertexArray(this.vao);
    if(!this.buffer) return;
    gl.uniform1i(this.kind,-1);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
    if(this.capacity!==this.data.length) {
      this.capacity=this.data.length;
      gl.bufferData(gl.ARRAY_BUFFER,this.data.byteLength,gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER,0,this.data,0,this.count*this.stride);
  }
  // The deep grid uses a second vertex array on the same program. Keep
  // its buffer on the GPU until new geometry arrives, across both eyes
  // and all intervening head rotations.
  bindField(gl,matrix,data,view,lines) {
    gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.projection,false,matrix);
    gl.uniform1i(this.kind,view.kind);
    gl.uniformMatrix4x3fv(this.change,false,view.change);
    gl.uniformMatrix3fv(this.rotation,false,view.rotation);
    gl.uniform3fv(this.offset,view.offset);
    gl.uniform1f(this.units,view.units);
    gl.uniform1f(this.curvatureRadius,view.radius);
    if(data!==this.cached) {
      this.cached=data;
      const fields=layout(view.kind===4,lines);
      const stride=fields.reduce((x,y)=>x+y);
      this.storage??=gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER,this.storage);
      gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
      if(this.fieldStride!==stride) {
        this.fieldStride=stride;
        if(this.fieldVAO) gl.deleteVertexArray(this.fieldVAO);
        this.fieldVAO=gl.createVertexArray();
        gl.bindVertexArray(this.fieldVAO);
        if(lines) {
          gl.bindBuffer(gl.ARRAY_BUFFER,this.quad);
          gl.enableVertexAttribArray(0);
          gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
          gl.bindBuffer(gl.ARRAY_BUFFER,this.storage);
        }
        let offset=0;
        fields.forEach((size,i)=>{
          const index=lines?i+1:i;
          gl.enableVertexAttribArray(index);
          gl.vertexAttribPointer(index,size,gl.FLOAT,false,stride*4,offset*4);
          if(lines) gl.vertexAttribDivisor(index,1);
          offset+=size;
        });
      }
    }
    gl.bindVertexArray(this.fieldVAO);
    return data.length/this.fieldStride;
  }
  dispose(gl) {
    if(this.storage) gl.deleteBuffer(this.storage);
    if(this.fieldVAO) gl.deleteVertexArray(this.fieldVAO);
    if(this.buffer) gl.deleteBuffer(this.buffer);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.program);
  }
}
// Vertex layouts shared by the worker and the two WebGL draw calls.
// Each endpoint uses four coordinates. Only Lie spaces need Jacobians.
export function layout(lie,lines) {
  const fields=lines?[4,4,4,1]:[4,4,1];
  if(lie) fields.push(...Array(lines?6:3).fill(3));
  return fields;
}
const colors=new Map();
export function style(data,i,color,alpha,size) {
  let rgb=colors.get(color);
  if(!rgb) {
    const hex=parseInt(color.slice(1),16);
    rgb=[(hex>>16)/255,((hex>>8)&255)/255,(hex&255)/255];
    colors.set(color,rgb);
  }
  data[i]=rgb[0];data[i+1]=rgb[1];data[i+2]=rgb[2];
  data[i+3]=alpha;data[i+4]=size;
}

export class VRRenderer {
  constructor(gl) {
    this.gl=gl;
    this.quad=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,this.quad);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
    try {
      this.sky=new Batch(gl,sky,this.quad,null,[]);
      this.lines=new Batch(gl,strokes,this.quad,[3,3,4,1],['halfView','clipNear']);
      this.dots=new Batch(gl,beads,null,[3,4,1],['halo','maxPoint']);
      this.panel=new Batch(gl,panel,this.quad,null,['center','dimensions','card']);
      this.maxPoint=gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1];
      this.texture=gl.createTexture();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D,this.texture);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.bindVertexArray(null);
    } catch(e) {
      this.dispose();
      throw e;
    }
  }
  begin(framebuffer,viewport,projectionMatrix) {
    const gl=this.gl,m=projectionMatrix,{x,y,width,height}=viewport;
    this.viewport=viewport;
    this.matrix=m;
    this.focal=height*m[5]*.5;
    this.near=-m[14]/(1-m[10]);
    this.lines.count=this.dots.count=0;
    this.card=this.field=null;
    gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(x,y,width,height);
    gl.viewport(x,y,width,height);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(.039,.067,.161,1);
    gl.clearDepth(1);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    this.sky.bind(gl,m);
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  }
  line(a,b,color,alpha=1,width=2) {
    let ax=a[0],ay=a[1],az=a[2],bx=b[0],by=b[1],bz=b[2];
    if(!(width>0 && alpha>0 && Number.isFinite(ax+ay+az+bx+by+bz+width+alpha))) return;
    // Clip before dividing by w to prevent exploding strokes behind the eye.
    const near=this.near*1.0001;
    if(az<near && bz<near) return;
    if(az<near) {
      const t=(near-az)/(bz-az);
      ax+=(bx-ax)*t;ay+=(by-ay)*t;az=near;
    } else if(bz<near) {
      const t=(near-bz)/(az-bz);
      bx+=(ax-bx)*t;by+=(ay-by)*t;bz=near;
    }
    // Trivial frustum rejects include the width of the round caps.
    const m=this.matrix,x=1+(width+2)/this.viewport.width,y=1+(width+2)/this.viewport.height;
    const u=ax*m[0]-az*m[8],v=ay*m[5]-az*m[9],s=bx*m[0]-bz*m[8],t=by*m[5]-bz*m[9];
    if((u>x*az && s>x*bz) || (u< -x*az && s< -x*bz) ||
       (v>y*az && t>y*bz) || (v< -y*az && t< -y*bz)) return;
    const batch=this.lines,i=batch.reserve(),d=batch.data;
    d[i]=ax;d[i+1]=ay;d[i+2]=az;d[i+3]=bx;d[i+4]=by;d[i+5]=bz;
    style(d,i+6,color,alpha,width);
  }
  dot(p,color,alpha=1,radius=3) {
    const x=p[0],y=p[1],z=p[2],m=this.matrix;
    if(!(radius>0 && alpha>0 && z>=this.near && Number.isFinite(x+y+z+alpha+radius))) return;
    if(Math.abs(x*m[0]-z*m[8])>z || Math.abs(y*m[5]-z*m[9])>z) return;
    const batch=this.dots,i=batch.reserve(),d=batch.data;
    d[i]=x;d[i+1]=y;d[i+2]=z;
    style(d,i+3,color,alpha,radius);
  }
  background(data,view) {this.field={data,view};}
  billboard(image,center,width,height) {
    this.card={image,center,width,height};
  }
  finish() {
    const {gl,matrix,viewport,lines,dots,panel}=this;
    gl.enable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    // Draw the cached geometry first, then the live elements.
    const passes=this.field ? [this.field,null] : [null];
    for(const field of passes) {
      if(field ? !field.data.lines.length : !lines.count) continue;
      const count=field ? lines.bindField(gl,matrix,field.data.lines,field.view,true) : lines.count;
      if(!field) lines.bind(gl,matrix);
      gl.uniform2f(lines.halfView,viewport.width/2,viewport.height/2);
      gl.uniform1f(lines.clipNear,this.near*1.0001);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,count);
    }
    for(const field of passes) {
      if(field ? !field.data.dots.length : !dots.count) continue;
      const count=field ? dots.bindField(gl,matrix,field.data.dots,field.view,false) : dots.count;
      if(!field) dots.bind(gl,matrix);
      gl.uniform1f(dots.maxPoint,this.maxPoint);
      gl.uniform1i(dots.halo,0);
      gl.drawArrays(gl.POINTS,0,count);
      gl.depthMask(false);
      gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1i(dots.halo,1);
      gl.drawArrays(gl.POINTS,0,count);
      gl.depthMask(true);
      gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    }
    gl.disable(gl.DEPTH_TEST);
    if(this.card) {
      const {image,center,width,height}=this.card;
      panel.bind(gl,matrix);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D,this.texture);
      if(image!==this.lastImage) {
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
        this.lastImage=image;
      }
      gl.uniform1i(panel.card,0);
      gl.uniform3f(panel.center,center[0],center[1],center[2]);
      gl.uniform2f(panel.dimensions,width,height);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindVertexArray(null);
  }
  dispose() {
    const gl=this.gl;
    for(const batch of [this.sky,this.lines,this.dots,this.panel]) batch?.dispose(gl);
    gl.deleteBuffer(this.quad);
    if(this.texture) gl.deleteTexture(this.texture);
    this.lastImage=this.card=null;
  }
}
