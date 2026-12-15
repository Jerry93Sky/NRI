struct Camera {vp:mat4x4f,sun:mat4x4f,eye:vec4f,time:vec4f}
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
@fragment fn fs(@builtin(position) p:vec4f)->@location(0) vec4f{
 let at=vec2i(p.xy);
 var c=textureLoad(frame,at,0).rgb;
 let z=dist(at);
 var ao=0.;var glow=vec3f(0.);
 let rot=fract(dot(floor(p.xy),vec2f(.75488,.56984)))*6.283;
 for(var j=0;j<16;j++){
  let a=rot+f32(j)*2.39996;let r=1.+f32(j);
  let u=vec2f(cos(a),sin(a));
  let delta=vec2i(round(r*u));
  let A=z-dist(at+delta);let B=z-dist(at-delta);
  ao+=min(1.,max(0.,(A+B-.021)/(.078+r*.007)))*(1.-smoothstep(.2,1.3,max(abs(A),abs(B))));
  let v=textureLoad(frame,at+vec2i(u*r*1.7),0).rgb;
  glow+=v*smoothstep(.72,1.,v.x)*smoothstep(.06,.43,v.y);
 }
 c*=1.-ao*.043;
 c+=glow*vec3f(.046,.029,.012);
 c=mix(c,vec3f(.26,.336,.423)*(1.-.84*g.time.y),.52*smoothstep(3.,21.,z-select(11.,35.,g.eye.w>.5)));
 c*=1.-.57*dot(p.xy/g.time.zw-.5,p.xy/g.time.zw-.5);
 return vec4f(c,1.);
}
