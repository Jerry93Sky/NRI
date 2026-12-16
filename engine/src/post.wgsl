struct Camera {vp:mat4x4f,sun:mat4x4f,eye:vec4f,time:vec4f,lights:array<vec4f,12>,materials:array<vec4f,128>,inv:mat4x4f,weather:vec4f,season:vec4f,solar:vec4f,storm:vec4f,options:vec4f}
@group(0) @binding(3) var sunDepth:texture_depth_2d;
@group(0) @binding(0) var frame:texture_2d<f32>;
@group(0) @binding(1) var depth:texture_depth_2d;
@group(0) @binding(2) var<uniform> g:Camera;
@vertex fn vs(@builtin(vertex_index) i:u32)->@builtin(position) vec4f {
 return vec4f(f32((i<<1u)&2u)*2.-1.,f32(i&2u)*2.-1.,0.,1.);
}
fn dist(p:vec2i)->f32{
 let d=textureLoad(depth,clamp(p,vec2i(0),vec2i(g.time.zw)-1),0);
 return select(8.415/(99.-98.915*d),.1+94.9*d,g.eye.w>.5);
}
// Integrate a low layer of river mist up to the nearest opaque surface.
fn mist(pixel:vec2f,depthValue:f32,rnd:f32,source:vec3f)->vec3f{
 let ndc=pixel/g.time.zw*vec2f(2.,-2.)+vec2f(-1.,1.);
 let h=g.inv*vec4f(ndc,depthValue,1.);
 let point=h.xyz/h.w;
 let near=g.inv*vec4f(ndc,0.,1.);
 let origin=near.xyz/near.w;
 let dir=normalize(point-origin);
 let segment=min(21.,length(point-origin));
 let stepSize=segment/10.;
 let night=smoothstep(.64,1.,g.time.y);
 var scatter=vec3f(0.);var transmission=1.;
 for(var j=0;j<10;j++){
 let p=point-dir*((f32(j)+rnd)*stepSize);
 let height=p.y+.17*sin(p.x*1.94+p.z*.96+g.time.x*.18)+.23*sin(p.z*1.38);
 let density=(1.-smoothstep(-.86,1.08,height))*(.11+.89*(1.-smoothstep(2.6,6.,abs(p.x-3.))));
 if(density<.003){continue;}
 let s=g.sun*vec4f(p,1.);
 let uv=vec2i((s.xy*vec2f(.5,-.5)+.5)*4096.);
 let lit=step(s.z-.0005,textureLoad(sunDepth,clamp(uv,vec2i(0),vec2i(4095)),0));
 let fog=mix(vec3f(.073,.101,.136),vec3f(.205,.231,.291),lit)*(1.-night*.78);
 let opacity=1.-exp(-density*(.018+g.weather.x*.022)*stepSize);
 scatter=mix(scatter,fog,opacity);
 transmission*=1.-opacity;
 }
 return source*transmission+scatter;
}
fn sheet(uv:vec2f,scale:f32,speed:f32)->f32{
 let p=vec2f(uv.x+.155*uv.y,uv.y-g.time.x*speed)*vec2f(123.,7.)*scale;
 let id=floor(p);
 let seed=fract(sin(dot(id,vec2f(17.7,43.72)))*1728.8);
 let d=abs(fract(p)-vec2f(.18+seed*.64,.49));
 return (1.-smoothstep(.017,.085,d.x))*(1.-smoothstep(.027,.144,d.y))*smoothstep(.64,.86,seed);
}
fn flakes(uv:vec2f,scale:f32,speed:f32)->f32{
 let p=uv*scale+vec2f(g.time.x*speed*.27,-g.time.x*speed);
 let id=floor(p);let seed=skyHash(id);
 let drift=sin(g.time.x*1.7+seed*75.)*.16;
 let d=length(fract(p)-vec2f(.25+.49*seed+drift,.2+.6*skyHash(id+5.)));
 return (1.-smoothstep(.013,.083,d))*smoothstep(.32,.68,seed);
}
fn pixel(p:vec2i)->vec3f{return textureLoad(frame,clamp(p,vec2i(0),vec2i(g.time.zw)-1),0).rgb;}
fn luminance(c:vec3f)->f32{return sqrt(dot(c,vec3f(.299,.587,.114)));}
fn filtered(p:vec2i)->vec3f{
 let c=pixel(p);let x=vec2i(1,0);let y=vec2i(0,1);
 let n=pixel(p-y);let s=pixel(p+y);let w=pixel(p-x);let e=pixel(p+x);
 let center=luminance(c);
 let l=vec4f(luminance(n),luminance(s),luminance(w),luminance(e));
 let hi=max(max(max(l.x,l.y),max(l.z,l.w)),center);
 let lo=min(min(min(l.x,l.y),min(l.z,l.w)),center);
 let contrast=hi-lo;
 if(contrast<max(.038,hi*.122)){return c;}
 let nw=luminance(pixel(p-x-y));let se=luminance(pixel(p+x+y));
 let ne=luminance(pixel(p+x-y));let sw=luminance(pixel(p-x+y));
 let vertical=abs(nw+ne-2.*l.x)+abs(sw+se-2.*l.y)+2.*abs(l.z+l.w-2.*center);
 let horizontal=abs(nw+sw-2.*l.z)+abs(ne+se-2.*l.w)+2.*abs(l.x+l.y-2.*center);
 let edges=select(l.xy,l.zw,vertical>horizontal);
 let adjacent=select(select(n,s,abs(l.x-center)<abs(l.y-center)),select(w,e,abs(l.z-center)<abs(l.w-center)),vertical>horizontal);
 let imbalance=abs((edges.x+edges.y)*.5-center)/contrast;
 let sub=abs(dot(l,vec4f(.25))-center)/contrast;
 return mix(c,adjacent,min(.41,.44*imbalance*imbalance+.19*sub));
}
@fragment fn fs(@builtin(position) p:vec4f)->@location(0) vec4f{
 let at=vec2i(p.xy);
 var c=filtered(at);
 let z=dist(at);
 var ao=0.;var glow=vec3f(0.);
 let rot=fract(dot(floor(p.xy),vec2f(.75488,.56984)))*6.283;
 for(var j=0;j<16;j++){
  let a=rot+f32(j)*2.39996;let r=1.+f32(j);
  let u=vec2f(cos(a),sin(a));
  let delta=vec2i(round(r*u));
  let A=z-dist(at+delta);let B=z-dist(at-delta);
  ao+=min(1.,max(0.,(A+B-.021)/(.078+r*.007)))*(1.-smoothstep(.2,1.3,max(abs(A),abs(B))));
  let v=pixel(at+vec2i(u*r*1.7));
  glow+=v*smoothstep(.72,1.,v.x)*smoothstep(.06,.43,v.y);
 }
 c*=1.-ao*.049;
 c=mist(p.xy,textureLoad(depth,at,0),rot/6.283,c);
 c+=glow*vec3f(.081,.046,.017);
 c=mix(c,vec3f(.26,.336,.423)*(1.-.84*g.time.y),.52*smoothstep(3.,21.,z-select(11.,35.,g.eye.w>.5)));
 let raw=textureLoad(depth,at,0);
 if(raw>.99999){
 let ndc=p.xy/g.time.zw*vec2f(2.,-2.)+vec2f(-1.,1.);
 let far=g.inv*vec4f(ndc,1.,1.);
 c=horizon(normalize(far.xyz/far.w-g.eye.xyz));
 }
 if(g.storm.y>.001){
 let uv=p.xy/g.time.w;
 let flakesNear=flakes(uv,18.,3.7)+.77*flakes(uv,34.,4.8)+.53*flakes(uv,67.,6.2);
 c=mix(c,vec3f(.64,.73,.85)*(1.-g.time.y*.56),.23*g.storm.y*smoothstep(1.,16.,z-select(0.,29.,g.eye.w>.5)));
 c=mix(c,vec3f(.91,.934,1.),min(.89,flakesNear*g.storm.y*.86));
 }
 if(g.weather.x>.001){
 let uv=p.xy/g.time.zw;
 let rain=sheet(uv,1.,1.37)+.68*sheet(uv,1.87,1.01)+.4*sheet(uv,2.67,.76);
 c+=vec3f(.24,.264,.29)*rain*g.weather.x*(.66-.38*g.time.y);
 c=mix(c,vec3f(.164,.209,.266)*(1.-g.time.y*.8),g.weather.x*.21*smoothstep(1.,16.,z-select(0.,29.,g.eye.w>.5)));
 }
 c*=1.-.57*dot(p.xy/g.time.zw-.5,p.xy/g.time.zw-.5);
 return vec4f(max(vec3f(0.),(c-.084)*1.054+.084),1.);
}
